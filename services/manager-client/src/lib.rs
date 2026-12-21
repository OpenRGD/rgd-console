#![forbid(unsafe_code)]
//! Candidate read-only Console consumer. No HTTP routes, installer, provider,
//! database, fallback or process supervisor. Schemas are exact Core resources
//! from the owner-provisioned build checkout, never fetched at runtime.
use jsonschema::{Resource, Retrieve, Uri, Validator};
use serde::de::{self, Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::{collections::{BTreeMap, BTreeSet}, fmt, io, path::{Path, Component}, time::Duration};
use std::os::unix::{ffi::OsStrExt, fs::{FileTypeExt, MetadataExt}};
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, net::UnixStream, time::timeout};

pub const MAX_FRAME: usize = 65_536;
const ABI_ID: &str = "urn:openrgd:manager-service:v0.1-candidate";
const METHODS: [&str; 7] = ["manager.describe","discovery.list","discovery.status","jobs.list","jobs.get","lifecycle.status","planning.preview"];
const SCHEMAS: [&[u8]; 6] = [
    include_bytes!(concat!(env!("RGD_CORE_CONTRACTS"), "/module-vocabulary/v0.1.0/schemas/module-vocabulary.schema.json")),
    include_bytes!(concat!(env!("RGD_CORE_CONTRACTS"), "/module-publication/v0.1.0/schemas/module-publication.schema.json")),
    include_bytes!(concat!(env!("RGD_CORE_CONTRACTS"), "/release-ledger/v0.1.0/schemas/release-ledger.schema.json")),
    include_bytes!(concat!(env!("RGD_CORE_CONTRACTS"), "/release-admission/v0.1.0/schemas/release-admission.schema.json")),
    include_bytes!(concat!(env!("RGD_CORE_CONTRACTS"), "/module-planning/v0.1.0/schemas/module-planning.schema.json")),
    include_bytes!(concat!(env!("RGD_CORE_CONTRACTS"), "/manager-service/v0.1.0/schemas/manager-service.schema.json")),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClientError(pub &'static str);
type Result<T> = std::result::Result<T, ClientError>;
impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result { f.write_str(self.0) }
}
impl std::error::Error for ClientError {}
fn need(condition: bool, code: &'static str) -> Result<()> {
    if condition { Ok(()) } else { Err(ClientError(code)) }
}
pub fn digest(raw: &[u8]) -> String { format!("sha256:{:x}", Sha256::digest(raw)) }

struct NoRetrieval;
impl Retrieve for NoRetrieval {
    fn retrieve(&self, _: &Uri<String>) -> std::result::Result<Value, Box<dyn std::error::Error + Send + Sync>> {
        Err(io::Error::new(io::ErrorKind::NotFound, "external schema resolution disabled").into())
    }
}

// serde_json::Value alone accepts repeated object keys. Reject them before
// semantic validation; reject floating-point lexemes, large integers, and
// bound total nodes/depth like Core's proposal.parse.
struct Strict(Value);
impl<'de> Deserialize<'de> for Strict {
    fn deserialize<D: Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Strict;
            fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result { f.write_str("bounded JSON without duplicate keys") }
            fn visit_bool<E: de::Error>(self,v:bool)->std::result::Result<Strict,E>{Ok(Strict(json!(v)))}
            fn visit_i64<E: de::Error>(self,v:i64)->std::result::Result<Strict,E>{
                if v.to_string().len()>16 {return Err(E::custom("integer bound"))}
                Ok(Strict(json!(v)))
            }
            fn visit_u64<E: de::Error>(self,v:u64)->std::result::Result<Strict,E>{
                if v.to_string().len()>16 {return Err(E::custom("integer bound"))}
                Ok(Strict(json!(v)))
            }
            fn visit_f64<E: de::Error>(self,_:f64)->std::result::Result<Strict,E>{Err(E::custom("noninteger number"))}
            fn visit_str<E: de::Error>(self,v:&str)->std::result::Result<Strict,E>{Ok(Strict(Value::String(v.into())))}
            fn visit_string<E: de::Error>(self,v:String)->std::result::Result<Strict,E>{Ok(Strict(Value::String(v)))}
            fn visit_unit<E: de::Error>(self)->std::result::Result<Strict,E>{Ok(Strict(Value::Null))}
            fn visit_none<E: de::Error>(self)->std::result::Result<Strict,E>{Ok(Strict(Value::Null))}
            fn visit_seq<A: SeqAccess<'de>>(self,mut a:A)->std::result::Result<Strict,A::Error>{
                let mut out=Vec::new();
                while let Some(v)=a.next_element::<Strict>()? {out.push(v.0);}
                Ok(Strict(Value::Array(out)))
            }
            fn visit_map<A: MapAccess<'de>>(self,mut a:A)->std::result::Result<Strict,A::Error>{
                let mut out=Map::new();
                while let Some((k,v))=a.next_entry::<String,Strict>()? {
                    if out.insert(k,v.0).is_some(){return Err(de::Error::custom("duplicate key"))}
                }
                Ok(Strict(Value::Object(out)))
            }
        }
        d.deserialize_any(V)
    }
}
fn strict(raw: &[u8]) -> Result<Value> {
    need(!raw.is_empty() && raw.len()<=MAX_FRAME,"FRAME_LIMIT")?;
    let Strict(v)=serde_json::from_slice(raw).map_err(|_|ClientError("JSON_INVALID"))?;
    let mut stack=vec![(&v,0usize)];let mut n=0;
    while let Some((item,depth))=stack.pop() {
        n+=1;need(n<=10_000 && depth<=32,"JSON_STRUCTURE_LIMIT")?;
        match item {
            Value::Object(m)=>stack.extend(m.values().map(|v|(v,depth+1))),
            Value::Array(a)=>stack.extend(a.iter().map(|v|(v,depth+1))),
            _=>{}
        }
    }
    Ok(v)
}

// Local Core encode_proposal encoding (not a general signing scheme or JCS).
// Sort keys explicitly even if serde_json preserve_order is enabled.
fn canonical(v:&Value)->Result<Vec<u8>> {
    fn string(s:&str,out:&mut String)->Result<()>{
        let encoded=serde_json::to_string(s).map_err(|_|ClientError("ENCODING"))?;
        for ch in encoded.chars(){
            if (ch as u32)>=0x7f {
                for u in ch.encode_utf16(&mut [0u16;2]).iter() {out.push_str(&format!("\\u{u:04x}"));}
            }else{out.push(ch);}
        }
        Ok(())
    }
    fn write(v:&Value,o:&mut String)->Result<()>{
        match v{
            Value::String(s)=>string(s,o)?,
            Value::Array(a)=>{
                o.push('[');for (i,x) in a.iter().enumerate(){if i>0{o.push(',')}write(x,o)?;}o.push(']');
            },
            Value::Object(m)=>{
                o.push('{');let mut ks:Vec<_>=m.keys().collect();ks.sort();
                for (i,k) in ks.iter().enumerate(){if i>0{o.push(',')}string(k,o)?;o.push(':');write(&m[*k],o)?;}o.push('}');
            },
            _=>o.push_str(&v.to_string())
        }
        Ok(())
    }
    let mut out=String::new();write(v,&mut out)?;out.push('\n');
    need(out.len()<=MAX_FRAME,"FRAME_LIMIT")?;Ok(out.into_bytes())
}
fn txt(v:&Value)->Result<&str>{v.as_str().ok_or(ClientError("RESPONSE_SEMANTICS"))}
fn list(v:&Value)->Result<&Vec<Value>>{v.as_array().ok_or(ClientError("RESPONSE_SEMANTICS"))}
fn key(v:&Value)->Result<(String,String)>{Ok((txt(&v["module_id"])?.into(),txt(&v["module_version"])?.into()))}
fn keys(v:&Value)->Result<Vec<(String,String)>>{list(v)?.iter().map(key).collect()}
fn sorted_unique<T:Ord>(a:&[T])->bool{a.windows(2).all(|x|x[0]<x[1])}
fn scope(v:&Value)->Result<()>{
    need(v["catalog_id"]==v["checkpoint"]["catalog_id"] && v["ledger_id"]==v["checkpoint"]["ledger_id"],"RESPONSE_SCOPE")
}
fn discovery(d:&Value,p:&Value,one:bool)->Result<()>{
    need(d["source_kind"]==p["source_kind"],"RESPONSE_SOURCE")?;
    let preview=d["source_kind"]=="CATALOG_PREVIEW";
    if preview {
        scope(&d["catalog_scope"])?;
        need(d["source_sha256"]==d["catalog_scope"]["catalog_sha256"],"RESPONSE_SCOPE")?;
    }else{need(d["catalog_scope"].is_null(),"RESPONSE_SCOPE")?;}
    let rows=if one{vec![&d["entry"]]}else{list(&d["entries"])?.iter().collect()};
    if one{need(key(rows[0])?==key(p)?,"RESPONSE_KEY")?;}
    let ks=rows.iter().map(|x|key(x)).collect::<Result<Vec<_>>>()?;
    need(sorted_unique(&ks),"RESPONSE_ORDER")?;
    for e in rows {
        let s=&e["local_status"];
        if preview{
            need(e["catalog_state"]!="LEGACY_CANDIDATE" && ["functional_roles","dependencies","artifact"].iter().all(|k|!e[*k].is_null())
                 && ["compatibility","installation","integrity","activation","execution","health"].iter().all(|k|s[*k]=="unknown")
                 && s["binary_sha256"].is_null(),"RESPONSE_STATE")?;
        }else{
            need(e["catalog_state"]=="LEGACY_CANDIDATE" && ["functional_roles","dependencies","artifact"].iter().all(|k|e[*k].is_null())
                 && ["compatibility","activation","execution","health"].iter().all(|k|s[*k]=="unknown"),"RESPONSE_STATE")?;
            let pair=(txt(&s["installation"])?,txt(&s["integrity"])?);
            need(matches!(pair,("absent","unknown")|("source_only","verified_local")|("present","verified_local")|("unknown","mismatch"))
                 && (!s["binary_sha256"].is_null())==(pair.0=="present"),"RESPONSE_STATE")?;
        }
    }
    Ok(())
}

// Validate the received graph closure and order; never choose versions or
// construct a plan. Core's resolver remains the Manager's responsibility.
fn lock_check(lock:&Value,p:&Value)->Result<()>{
    scope(&lock["catalog_scope"])?;
    need(lock["catalog_scope"]["catalog_sha256"]==p["catalog_sha256"]
         && lock["plan_request_sha256"]==digest(&canonical(&p["request"])?),"RESPONSE_LOCK_BINDING")?;
    let roots=keys(&lock["roots"])?;let mut requested=keys(&p["request"]["roots"])?;requested.sort();
    need(roots==requested && sorted_unique(&roots),"RESPONSE_LOCK_ROOTS")?;
    let order=keys(&lock["releases"])?;
    let unique:BTreeSet<_>=order.iter().collect();
    let ids:BTreeSet<_>=order.iter().map(|k|&k.0).collect();
    need(unique.len()==order.len() && ids.len()==order.len(),"RESPONSE_LOCK_KEYS")?;
    let mut graph=BTreeMap::new();
    for item in list(&lock["releases"])?{
        let deps=keys(&item["dependencies"])?;
        need(sorted_unique(&deps) && deps.iter().all(|k|unique.contains(k)),"RESPONSE_LOCK_DEPENDENCIES")?;
        graph.insert(key(item)?,deps);
    }
    let mut reached=BTreeSet::new();let mut stack=roots.clone();
    while let Some(k)=stack.pop(){
        if reached.insert(k.clone()){stack.extend(graph.get(&k).ok_or(ClientError("RESPONSE_LOCK_ROOTS"))?.iter().cloned());}
    }
    need(reached.len()==order.len(),"RESPONSE_LOCK_CLOSURE")?;
    let mut done=BTreeSet::new();
    for k in &order {
        let next=graph.iter().find(|(id,ds)|!done.contains(*id) && ds.iter().all(|d|done.contains(d))).map(|(id,_)|id);
        need(next==Some(k),"RESPONSE_LOCK_ORDER")?;
        done.insert(k.clone());
    }
    Ok(())
}

pub struct Abi { request: Validator, response: Validator }
impl Abi {
    pub fn new()->Result<Self>{
        fn validator(kind:&str)->Result<Validator>{
            let mut options=jsonschema::draft202012::options().with_retriever(NoRetrieval);
            for raw in SCHEMAS {
                let v:Value=serde_json::from_slice(raw).map_err(|_|ClientError("CORE_SCHEMA_INVALID"))?;
                let id=v["$id"].as_str().ok_or(ClientError("CORE_SCHEMA_INVALID"))?.to_owned();
                options=options.with_resource(id,Resource::from_contents(v).map_err(|_|ClientError("CORE_SCHEMA_INVALID"))?);
            }
            options.build(&json!({"$ref":format!("{ABI_ID}#/$defs/{kind}")})).map_err(|_|ClientError("CORE_SCHEMA_INVALID"))
        }
        Ok(Self{request:validator("Request")?,response:validator("Response")?})
    }
    pub fn request(&self,raw:&[u8])->Result<Value>{
        let q=strict(raw)?;need(self.request.is_valid(&q),"REQUEST_SCHEMA")?;Ok(q)
    }
    pub fn validate(&self,request_raw:&[u8],response_raw:&[u8])->Result<Value>{
        let q=self.request(request_raw)?;let r=strict(response_raw)?;
        need(self.response.is_valid(&r),"RESPONSE_SCHEMA")?;
        need(r["request_id"]==q["request_id"] && r["method"]==q["method"] && r["request_sha256"]==digest(request_raw),"RESPONSE_CORRELATION")?;
        if r["status"]=="ERROR"{return Ok(r)}
        let v=&r["result"];let p=&q["params"];
        match txt(&q["method"])?{
            "manager.describe"=>{
                let methods=list(&v["methods"])?.iter().map(txt).collect::<Result<Vec<_>>>()?;
                let sources=list(&v["discovery_sources"])?.iter().map(txt).collect::<Result<Vec<_>>>()?;
                need(sorted_unique(&methods)&&sorted_unique(&sources)&&sources.contains(&"LEGACY_LOCAL")
                     && METHODS.iter().filter(|m|**m!="planning.preview").all(|m|methods.contains(m)),"RESPONSE_CAPABILITIES")?;
                let preview=sources.contains(&"CATALOG_PREVIEW");
                need(preview==methods.contains(&"planning.preview") && preview!=v["preview_snapshot_sha256"].is_null(),"RESPONSE_CAPABILITIES")?;
            },
            "discovery.list"=>discovery(v,p,false)?,
            "discovery.status"=>discovery(v,p,true)?,
            "jobs.get"=>need(v["job_id"]==p["job_id"],"RESPONSE_JOB")?,
            "jobs.list"=>{
                let rows=list(&v["jobs"])?;
                let ids=rows.iter().map(|j|txt(&j["job_id"])).collect::<Result<Vec<_>>>()?;
                let limit=p["limit"].as_u64().ok_or(ClientError("REQUEST_SCHEMA"))? as usize;
                need(sorted_unique(&ids)&&ids.len()<=limit&&ids.iter().all(|id|p["after_job_id"].as_str().map_or(true,|after|*id>after)),"RESPONSE_PAGE")?;
                need(v["next_after_job_id"].is_null() || (ids.len()==limit && v["next_after_job_id"].as_str()==ids.last().copied()),"RESPONSE_PAGE")?;
            },
            "lifecycle.status"=>need(key(v)?==key(p)?,"RESPONSE_KEY")?,
            "planning.preview"=>{
                need(v["lock_sha256"]==digest(&canonical(&v["lock"])?),"RESPONSE_LOCK_DIGEST")?;
                lock_check(&v["lock"],p)?;
            },
            _=>return Err(ClientError("REQUEST_SCHEMA"))
        }
        Ok(r)
    }
}

fn endpoint(path:&Path,uid:u32)->Result<()>{
    need(uid!=0 && path.is_absolute() && path.as_os_str().as_bytes().len()<=103
         && !path.components().any(|c|matches!(c,Component::ParentDir)),"SOCKET_PATH")?;
    let parent=path.parent().ok_or(ClientError("SOCKET_PATH"))?;
    for p in path.ancestors().skip(1){
        let md=std::fs::symlink_metadata(p).map_err(|_|ClientError("SOCKET_UNAVAILABLE"))?;
        need(md.is_dir() && !md.file_type().is_symlink(),"SOCKET_PATH")?;
    }
    let d=std::fs::symlink_metadata(parent).map_err(|_|ClientError("SOCKET_UNAVAILABLE"))?;
    need(d.uid()==uid && d.mode()&0o077==0,"SOCKET_DIRECTORY")?;
    let s=std::fs::symlink_metadata(path).map_err(|_|ClientError("SOCKET_UNAVAILABLE"))?;
    need(s.file_type().is_socket() && s.uid()==uid && s.mode()&0o077==0,"SOCKET_IDENTITY")
}
pub async fn call(abi:&Abi,path:&Path,expected_uid:u32,raw:&[u8])->Result<Value>{
    abi.request(raw)?;endpoint(path,expected_uid)?;
    let response=timeout(Duration::from_secs(5),async{
        let mut s=UnixStream::connect(path).await.map_err(|_|ClientError("SERVICE_UNAVAILABLE"))?;
        need(s.peer_cred().map_err(|_|ClientError("PEER_UNAVAILABLE"))?.uid()==expected_uid,"PEER_REJECTED")?;
        s.write_all(&(raw.len() as u32).to_be_bytes()).await.map_err(|_|ClientError("TRANSPORT"))?;
        s.write_all(raw).await.map_err(|_|ClientError("TRANSPORT"))?;
        s.shutdown().await.map_err(|_|ClientError("TRANSPORT"))?;
        let mut header=[0;4];s.read_exact(&mut header).await.map_err(|_|ClientError("FRAME_TRUNCATED"))?;
        let n=u32::from_be_bytes(header) as usize;need(n>0&&n<=MAX_FRAME,"FRAME_LIMIT")?;
        let mut out=vec![0;n];s.read_exact(&mut out).await.map_err(|_|ClientError("FRAME_TRUNCATED"))?;
        let mut extra=[0];need(s.read(&mut extra).await.map_err(|_|ClientError("TRANSPORT"))?==0,"FRAME_TRAILING")?;
        Ok(out)
    }).await.map_err(|_|ClientError("SERVICE_TIMEOUT"))??;
    abi.validate(raw,&response)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn strict_parser() {
        for raw in [b"{\"a\":1,\"a\":2}".as_slice(),b"{\"a\":{\"x\":1,\"x\":2}}",b"1.0",b"1e0",b"10000000000000000",b"\"\\ud800\"",b"null\0"]{
            assert!(strict(raw).is_err());
        }
        assert!(strict(b"{\"a\":1}").is_ok());
        assert!(strict(&vec![b' ';MAX_FRAME+1]).is_err());
    }
    #[test] fn exact_encoding(){
        assert_eq!(canonical(&json!({"z":"é😀\u{7f}","a":[true,null,1]})).unwrap(),b"{\"a\":[true,null,1],\"z\":\"\\u00e9\\ud83d\\ude00\\u007f\"}\n");
    }
    #[test] fn schema_load_and_no_writes(){
        let a=Abi::new().unwrap();
        let mut q=json!({"schema_version":"openrgd.manager-service-request.v0.1-candidate","abi_version":"0.1.0","request_id":"1".repeat(32),"method":"manager.describe","params":{},"grants_authority":false});
        assert!(a.request(&canonical(&q).unwrap()).is_ok());
        q["method"]=json!("jobs.run");
        assert!(a.request(&canonical(&q).unwrap()).is_err());
    }
}
