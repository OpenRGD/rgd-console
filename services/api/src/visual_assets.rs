//! Candidate local archive asset consumer. No extraction, network, device or
//! canonical/physical identity authority. Reuse the imported RGD and Core schema.
use crate::{model::ImportedModel, model_import};
use serde::de::{self, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest,Sha256};
use std::{collections::{HashSet,BTreeMap},fmt,io::{Cursor,Read},sync::OnceLock};
use zip::{ZipArchive,CompressionMethod};

const MANIFEST: &str = "assets/visual/manifest.json";
const MAX_MANIFEST: usize = 1024*1024;
const MAX_INFLATED: u64 = 16*1024*1024;
const MAX_RENDER_BLOB: usize = 2*1024*1024;
const MAX_GLTF_JSON: usize = 256*1024;
static SCHEMA: OnceLock<Result<jsonschema::Validator,()>> = OnceLock::new();
type VResult<T> = Result<T,&'static str>;
fn need(ok:bool,reason:&'static str)->VResult<()> { if ok {Ok(())} else {Err(reason)} }
fn digest(raw:&[u8])->String {format!("sha256:{:x}",Sha256::digest(raw))}

// serde_json's generic Value alone accepts duplicate object fields. Refuse them
// at any depth before schema checks; JSON decoder recursion limit remains on.
struct Strict(Value);
impl<'de> Deserialize<'de> for Strict {
    fn deserialize<D:Deserializer<'de>>(d:D)->Result<Self,D::Error>{
        struct S;
        impl<'de> Visitor<'de> for S {
            type Value=Strict;
            fn expecting(&self,f:&mut fmt::Formatter)->fmt::Result{f.write_str("strict JSON")}
            fn visit_bool<E:de::Error>(self,v:bool)->Result<Strict,E>{Ok(Strict(Value::Bool(v)))}
            fn visit_i64<E:de::Error>(self,v:i64)->Result<Strict,E>{Ok(Strict(Value::from(v)))}
            fn visit_u64<E:de::Error>(self,v:u64)->Result<Strict,E>{Ok(Strict(Value::from(v)))}
            fn visit_f64<E:de::Error>(self,v:f64)->Result<Strict,E>{
                serde_json::Number::from_f64(v).map(|n|Strict(Value::Number(n))).ok_or_else(||E::custom("non-finite"))
            }
            fn visit_str<E:de::Error>(self,v:&str)->Result<Strict,E>{Ok(Strict(Value::String(v.into())))}
            fn visit_string<E:de::Error>(self,v:String)->Result<Strict,E>{Ok(Strict(Value::String(v)))}
            fn visit_unit<E:de::Error>(self)->Result<Strict,E>{Ok(Strict(Value::Null))}
            fn visit_none<E:de::Error>(self)->Result<Strict,E>{Ok(Strict(Value::Null))}
            fn visit_seq<A:SeqAccess<'de>>(self,mut a:A)->Result<Strict,A::Error>{
                let mut v=Vec::new();while let Some(x)=a.next_element::<Strict>()?{v.push(x.0);}Ok(Strict(Value::Array(v)))
            }
            fn visit_map<A:MapAccess<'de>>(self,mut a:A)->Result<Strict,A::Error>{
                let mut m=Map::new();while let Some((k,x))=a.next_entry::<String,Strict>()?{
                    if m.insert(k,x.0).is_some(){return Err(de::Error::custom("duplicate key"))}
                }Ok(Strict(Value::Object(m)))
            }
        }
        d.deserialize_any(S)
    }
}
fn strict(raw:&[u8])->VResult<Value>{serde_json::from_slice::<Strict>(raw).map(|x|x.0).map_err(|_|"JSON visuale non valido o ambiguo")}
fn schema(v:&Value)->VResult<()>{
    let compiled=SCHEMA.get_or_init(||{
        let schema:Value=serde_json::from_str(include_str!("visual-assets.schema.json")).map_err(|_|())?;
        jsonschema::draft202012::options().build(&schema).map_err(|_|())
    }).as_ref().map_err(|_|"Schema visuale non disponibile")?;
    need(compiled.is_valid(v),"Manifest visuale non conforme al candidato Core")
}
fn text<'a>(v:&'a Value,k:&str)->VResult<&'a str>{v.get(k).and_then(Value::as_str).ok_or("Campo visuale non valido")}
fn safe_path(s:&str)->bool{
    !s.is_empty()&&!s.starts_with('/')&&!s.contains('\\')&&!s.contains('\0')
      &&!s.split('/').any(|p|p.is_empty()||p=="."||p=="..")
}
fn glb_uint(b:&[u8],at:usize)->VResult<usize>{Ok(u32::from_le_bytes(b.get(at..at+4).ok_or("GLB troncato")?.try_into().map_err(|_|"GLB troncato")?) as usize)}
fn no_uri(v:&Value)->bool{
    match v{
        Value::Object(o)=>!o.contains_key("uri")&&o.values().all(no_uri),
        Value::Array(a)=>a.iter().all(no_uri),
        _=>true,
    }
}
fn check_glb(raw:&[u8])->VResult<()>{
    need(raw.len()>=20&&raw.get(..4)==Some(b"glTF")&&glb_uint(raw,4)?==2&&glb_uint(raw,8)?==raw.len(),"GLB header non valido")?;
    let n=glb_uint(raw,12)?;
    need(n>0&&n<=MAX_GLTF_JSON&&n%4==0&&raw.get(16..20)==Some(b"JSON")&&20+n<=raw.len(),"GLB JSON chunk non valido")?;
    let data=strict(&raw[20..20+n])?;
    need(data["asset"]["version"]=="2.0"&&no_uri(&data),"GLB con versione o risorse esterne non ammesse")?;
    let end=20+n;
    if end<raw.len(){
        need(end+8<=raw.len()&&raw.get(end+4..end+8)==Some(b"BIN\0"),"GLB chunk non ammesso")?;
        let size=glb_uint(raw,end)?;
        need(size%4==0&&end+8+size==raw.len(),"GLB BIN non valido")?;
    }
    Ok(())
}
#[derive(Serialize)]
pub struct VisualReport{
    pub schema_version:&'static str,pub model_id:String,pub source_sha256:String,
    pub status:&'static str,pub manifest_sha256:Option<String>,pub manifest_json:Option<String>,
    pub physical_pose_verified:bool,pub canonical_integrity_verified:bool,pub actuation_enabled:bool,
}
pub struct Asset{pub sha:String,pub data:Vec<u8>}
pub struct VisualBundle{pub report:VisualReport,pub render:BTreeMap<String,Asset>}
fn base_report(model:&ImportedModel)->VisualReport{
    VisualReport{schema_version:"console.visual-assets.v0.1-candidate",model_id:model.model_id.clone(),
        source_sha256:model.source_sha256.clone(),status:"not_declared",manifest_sha256:None,manifest_json:None,
        physical_pose_verified:false,canonical_integrity_verified:false,actuation_enabled:false}
}
fn read_zip(zip:&mut ZipArchive<Cursor<&[u8]>>,name:&str,limit:usize)->VResult<Vec<u8>>{
    let entry=zip.by_name(name).map_err(|_|"Asset dichiarato non presente")?;
    let size=entry.size();
    need(!entry.is_dir()&&size<=limit as u64,"Asset oltre il budget")?;
    let mut raw=Vec::with_capacity(size as usize);
    entry.take(limit as u64+1).read_to_end(&mut raw).map_err(|_|"Asset non leggibile")?;
    need(raw.len()<=limit&&raw.len() as u64==size,"Asset troncato o oltre il budget")?;
    Ok(raw)
}
pub fn inspect(raw:&[u8],model:&ImportedModel)->VResult<VisualBundle>{
    need(!raw.is_empty()&&raw.len()<=model_import::MAX_UPLOAD_BYTES,"Archivio oltre il limite esistente")?;
    need(digest(raw)==model.source_sha256,"Digest archivio non corrispondente")?;
    let mut zip=ZipArchive::new(Cursor::new(raw)).map_err(|_|"Archivio non leggibile")?;
    need(zip.len()<=256,"Troppe voci ZIP")?;
    let mut report=base_report(model);
    let mut render=BTreeMap::new();
    let candidates:Vec<String>=zip.file_names().filter(|n|n.ends_with(MANIFEST)).map(str::to_owned).collect();
    if candidates.is_empty(){return Ok(VisualBundle{report,render})}
    need(candidates.len()==1,"Manifest visuale ambiguo")?;
    let name=&candidates[0];
    let root=name.strip_suffix(MANIFEST).ok_or("Manifest visuale non valido")?;
    need(root.is_empty()||(root.ends_with('/')&&!root.trim_end_matches('/').contains('/')),"Radice visuale ambigua")?;
    need(zip.file_names().any(|n|n==format!("{root}spec/01_foundation/description.jsonc")),"Foundation non associata agli asset")?;
    let mut paths=HashSet::new();let mut total=0u64;
    for i in 0..zip.len(){
        let entry=zip.by_index(i).map_err(|_|"Voce ZIP non leggibile")?;
        let p=entry.name().trim_end_matches('/');
        need(safe_path(p)&&paths.insert(p.to_owned()),"Percorso ZIP ambiguo o non sicuro")?;
        need(!matches!(entry.unix_mode(),Some(m) if m&0o170000==0o120000),"Link ZIP non ammesso")?;
        need(matches!(entry.compression(),CompressionMethod::Stored|CompressionMethod::Deflated),"Compressione ZIP non ammessa")?;
        total=total.checked_add(entry.size()).ok_or("ZIP oltre il budget")?;
        need(total<=MAX_INFLATED,"ZIP oltre il budget esistente")?;
    }
    let bytes=read_zip(&mut zip,name,MAX_MANIFEST)?;
    let v=strict(&bytes)?;schema(&v)?;
    let mut credits=HashSet::new();
    if let Some(rows)=v["attribution"].as_array(){for c in rows{need(credits.insert(text(c,"id")?),"Attribuzione duplicata")?;}}
    let links:HashSet<&str>=model.links.iter().map(|l|l.id.as_str()).collect();
    need(links.len()==model.links.len(),"Link Foundation ambigui")?;
    let rows=v["assets"].as_array().ok_or("Asset mancanti")?;
    let mut ids=HashSet::new();let mut used=HashSet::new();
    for a in rows{
        let id=text(a,"asset_id")?;let path=text(a,"path")?;let fmt=text(a,"media_format")?;let role=text(a,"role")?;
        need(ids.insert(id)&&used.insert(path)&&links.contains(text(a,"link_id")?),"Asset duplicato o link non dichiarato")?;
        need(safe_path(path)&&path.ends_with(&format!(".{fmt}")),"Path visuale non conforme")?;
        need(match role{
            "visual_runtime"=>matches!(fmt,"glb"|"stl"),
            "visual_source"=>matches!(fmt,"glb"|"stl"|"usd"|"usda"|"step"|"stp"),
            "collision_preview"=>matches!(fmt,"glb"|"stl"|"usd"|"usda"),
            _=>false},"Ruolo e formato visuale incompatibili")?;
        if let Some(c)=a["attribution_ref"].as_str(){need(credits.contains(c),"Attribuzione non risolta")?;}
        let size=a["size_bytes"].as_u64().ok_or("Dimensione asset non valida")?;
        need(size<=MAX_INFLATED,"Asset oltre il budget")?;
        let content=read_zip(&mut zip,&format!("{root}{path}"),size as usize)?;
        let sha=digest(&content);
        need(content.len() as u64==size&&sha==text(a,"sha256")?,"Dimensione o digest asset non corrispondenti")?;
        if fmt=="glb"{check_glb(&content)?;}
        // This is a byte-verified delivery subset, not admission to the WebGL
        // renderer. Browser checks the stricter static mesh profile separately.
        if role=="visual_runtime"&&fmt=="glb"&&content.len()<=MAX_RENDER_BLOB{
            render.insert(id.to_owned(),Asset{sha,data:content});
        }
    }
    for a in rows{
        if let Some(from)=a["derived_from_asset_id"].as_str(){
            need(ids.contains(from)&&from!=text(a,"asset_id")?,"Derivazione asset non risolta")?;
        }
    }
    report.status="archive_verified_candidate";
    report.manifest_sha256=Some(digest(&bytes));
    report.manifest_json=Some(String::from_utf8(bytes).map_err(|_|"Manifest non UTF-8")?);
    Ok(VisualBundle{report,render})
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::io::Write;
    use zip::{ZipWriter,write::SimpleFileOptions};
    fn glb(json:&str)->Vec<u8>{
        let mut j=json.as_bytes().to_vec();while j.len()%4!=0{j.push(b' ');}
        let mut b=b"glTF".to_vec();b.extend(2u32.to_le_bytes());b.extend(((20+j.len()) as u32).to_le_bytes());
        b.extend((j.len() as u32).to_le_bytes());b.extend(b"JSON");b.extend(j);b
    }
    fn zip_bundle(blob:&[u8],link:&str,bad_hash:bool,duplicate:bool)->Vec<u8>{
        let manifest=serde_json::json!({"schema_version":"rgd.visual-assets.v0.1-candidate","evidence_class":"UPSTREAM_MODEL_REFERENCE_UNVERIFIED","source_profile_ref":"synthetic-fixture","coordinate_frame":{"up_axis":"Z_UP","forward_axis":"X_FORWARD","linear_unit":"m","angular_unit":"rad"},"assets":[{"asset_id":"mesh_a","link_id":link,"role":"visual_runtime","path":"assets/visual/mesh_a.glb","media_format":"glb","sha256":if bad_hash{format!("sha256:{}","0".repeat(64))}else{digest(blob)},"size_bytes":blob.len(),"origin_xyz_m":[0,0,0],"origin_rpy_rad":[0,0,0],"mesh_scale_xyz":[1,1,1],"provenance":"UPSTREAM_SOURCE","license_id":"TEST_FIXTURE"}]});
        let mut z=ZipWriter::new(Cursor::new(Vec::new()));let o=SimpleFileOptions::default();
        let manifest_bytes=serde_json::to_vec(&manifest).unwrap();
        for (path,data) in [("spec/01_foundation/description.jsonc",br#"{"meta_group":{"model_id_str":"fixture"},"kinematic_chain_list":[{"link_id_str":"root"},{"link_id_str":"arm"}]}"#.as_slice()),(MANIFEST,manifest_bytes.as_slice()),("assets/visual/mesh_a.glb",blob)] {
            z.start_file(path,o).unwrap();z.write_all(data).unwrap();
        }
        // Duplicate non-JSONC entry in the visual archive must not be accepted.
        if duplicate{z.start_file("assets/visual/mesh_a.glb/",o).unwrap();z.write_all(b"x").unwrap();}
        z.finish().unwrap().into_inner()
    }
    fn review(raw:&[u8])->VResult<VisualBundle>{let model=model_import::inspect_bundle(raw,"fixture.rgd").map_err(|_|"RGD rifiutato")?;inspect(raw,&model)}
    #[test]fn exact_source_and_empty_scene_are_byte_verified_not_physical(){
        let b=zip_bundle(&glb(r#"{"asset":{"version":"2.0"},"scenes":[{"nodes":[]}],"scene":0}"#),"arm",false,false);
        let v=review(&b).unwrap();assert_eq!(v.report.status,"archive_verified_candidate");assert!(!v.report.canonical_integrity_verified&&!v.report.physical_pose_verified&&!v.report.actuation_enabled);
        assert_eq!(v.render.len(),1);
    }
    #[test]fn reject_hash_unknown_link_duplicate_and_external_glb(){
        let g=glb(r#"{"asset":{"version":"2.0"},"scenes":[{"nodes":[]}],"scene":0}"#);
        for b in [zip_bundle(&g,"missing",false,false),zip_bundle(&g,"arm",true,false),zip_bundle(&g,"arm",false,true),
                  zip_bundle(&glb(r#"{"asset":{"version":"2.0"},"buffers":[{"uri":"https://example.invalid/x"}]}"#),"arm",false,false)]{
            assert!(review(&b).is_err());
        }
    }
    #[test]fn duplicate_json_and_changed_archive_refused(){
        assert!(strict(br#"{"a":1,"a":2}"#).is_err());
        let g=glb(r#"{"asset":{"version":"2.0"},"scenes":[{"nodes":[]}],"scene":0}"#);
        let b=zip_bundle(&g,"arm",false,false);let mut m=model_import::inspect_bundle(&b,"fixture.rgd").unwrap();m.source_sha256=format!("sha256:{}","0".repeat(64));
        assert!(inspect(&b,&m).is_err());
    }
}
