#![forbid(unsafe_code)]
use openrgd_console_manager_client::{Abi,call,ClientError,MAX_FRAME};
use std::{io::{self,Read},path::Path};

#[tokio::main(flavor="current_thread")]
async fn main(){
    let result=run().await;
    match result {
        Ok(value)=>{
            println!("{}",value);
            if value["status"]=="ERROR"{std::process::exit(2);}
        },
        Err(e)=>{eprintln!("{}",e);std::process::exit(2);}
    }
}
async fn run()->Result<serde_json::Value,ClientError>{
    let args:Vec<_>=std::env::args().collect();
    if args.len()!=3{return Err(ClientError("USAGE_SOCKET_EXPECTED_UID"))}
    let uid=args[2].parse::<u32>().map_err(|_|ClientError("UID_INVALID"))?;
    let mut raw=Vec::new();
    io::stdin().take((MAX_FRAME+1) as u64).read_to_end(&mut raw).map_err(|_|ClientError("REQUEST_READ"))?;
    let abi=Abi::new()?;
    call(&abi,Path::new(&args[1]),uid,&raw).await
}
