//! Thin and strictly bounded Console -> private Module Agent bridge.
//! Console NEVER invokes git/cargo or module binaries itself. The agent is
//! not exposed by the Caddy gateway and has no host-device permissions.
use axum::http::StatusCode;
use serde::Deserialize;
use serde_json::Value;
use std::time::Duration;

const DEFAULT_AGENT: &str = "http://module-agent:8090";

#[derive(Debug)]
pub struct ManagerError {
    pub status: StatusCode,
    pub message: String,
}
impl ManagerError {
    fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self { status, message: message.into() }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct InstallRequest {
    module_id: String,
    version: String,
    mode: String,
    confirmation: String,
}

impl InstallRequest {
    fn validate(&self) -> Result<(), ManagerError> {
        let segments: Vec<&str> = self.module_id.split('.').collect();
        let valid_id = segments.len() > 1 && segments.iter().all(|segment| {
            !segment.is_empty()
                && segment.as_bytes().first().is_some_and(|b| b.is_ascii_lowercase())
                && segment.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        });
        if !valid_id || self.module_id.len() > 128 {
            return Err(ManagerError::new(StatusCode::UNPROCESSABLE_ENTITY, "ID modulo non valido"));
        }
        let parts: Vec<&str> = self.version.split('.').collect();
        if parts.len() != 3 || parts.iter().any(|part| part.is_empty() || !part.bytes().all(|ch| ch.is_ascii_digit()))
            || self.version.len() > 32 {
            return Err(ManagerError::new(StatusCode::UNPROCESSABLE_ENTITY, "Versione non valida"));
        }
        if self.mode != "build" && self.mode != "source_only" {
            return Err(ManagerError::new(StatusCode::UNPROCESSABLE_ENTITY, "Modalità installazione sconosciuta"));
        }
        let phrase = format!("INSTALL {}@{} {}", self.module_id, self.version, self.mode);
        if self.confirmation != phrase {
            return Err(ManagerError::new(StatusCode::FORBIDDEN, "Approvazione esplicita non corrispondente"));
        }
        Ok(())
    }
}

fn agent_origin() -> Result<String, ManagerError> {
    let value = std::env::var("CONSOLE_MODULE_AGENT_URL")
        .unwrap_or_else(|_| DEFAULT_AGENT.to_owned());
    // This setting is only for a Docker-local service or an explicit loopback
    // developer test; never allow the browser or request to choose a remote URL.
    if value == "http://module-agent:8090" || value == "http://127.0.0.1:8090" {
        Ok(value)
    } else {
        Err(ManagerError::new(StatusCode::SERVICE_UNAVAILABLE, "URL Module Agent non consentito"))
    }
}

async fn relay(method: reqwest::Method, path: &str, payload: Option<Value>) -> Result<Value, ManagerError> {
    let base = agent_origin()?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(4))
        .timeout(Duration::from_secs(18))
        .build()
        .map_err(|_| ManagerError::new(StatusCode::SERVICE_UNAVAILABLE, "Impossibile inizializzare client locale"))?;
    let mut request = client.request(method, format!("{base}{path}"));
    if let Some(json) = payload { request = request.json(&json); }
    let response = request.send().await
        .map_err(|_| ManagerError::new(StatusCode::SERVICE_UNAVAILABLE, "Module Agent non raggiungibile o scaduto"))?;
    let status = response.status();
    let body: Value = response.json().await
        .map_err(|_| ManagerError::new(StatusCode::BAD_GATEWAY, "Risposta Module Agent non valida"))?;
    if !status.is_success() {
        return Err(ManagerError::new(
            StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY),
            body.get("error").and_then(Value::as_str).unwrap_or("Module Agent ha rifiutato la richiesta"),
        ));
    }
    Ok(body)
}

pub async fn catalog() -> Result<Value, ManagerError> {
    relay(reqwest::Method::GET, "/internal/v1/catalog", None).await
}
pub async fn health() -> Result<Value, ManagerError> {
    relay(reqwest::Method::GET, "/internal/v1/healthz", None).await
}
pub async fn install(request: InstallRequest) -> Result<Value, ManagerError> {
    request.validate()?;
    let body = serde_json::json!({
        "module_id": request.module_id, "version": request.version,
        "mode": request.mode, "confirmation": request.confirmation,
    });
    relay(reqwest::Method::POST, "/internal/v1/install", Some(body)).await
}
pub async fn job_status(job_id: &str) -> Result<Value, ManagerError> {
    if job_id.len() != 32 || !job_id.bytes().all(|ch| ch.is_ascii_hexdigit()) {
        return Err(ManagerError::new(StatusCode::BAD_REQUEST, "Job ID non valido"));
    }
    relay(reqwest::Method::GET, &format!("/internal/v1/jobs/{job_id}"), None).await
}


/// Send only the previously imported ZIP bytes to the isolated, non-actuating
/// Module Agent. No arbitrary executable/args/path is chosen by the caller.
pub const CAL_VERSIONED_CONTRACT: &str = "console.passive-calibration.versioned.v0.1-candidate";
pub const CAL_VERSIONED_WRAPPER: &str = "console.calibration-inspection.versioned.v0.1-candidate";
pub fn cal_source_pin(version: &str) -> Option<&'static str> {
    match version { "0.2.0" => Some("81700401e2fa6d370a86b6c1f5a48802bc5f1fc7"), "0.2.1" => Some("292d42aab5e04392b736693233811734bffb603e"), _ => None }
}
fn valid_sha256(value: Option<&Value>) -> bool {
    value.and_then(Value::as_str).and_then(|s| s.strip_prefix("sha256:")).is_some_and(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
}
pub fn versioned_identity(body: &Value, version: &str) -> bool {
    cal_source_pin(version).is_some_and(|pin| body.get("source_commit").and_then(Value::as_str) == Some(pin))
        && body.get("module_id").and_then(Value::as_str) == Some("org.openrgd.calibration")
        && body.get("module_version").and_then(Value::as_str) == Some(version)
        && body.get("inspection_contract").and_then(Value::as_str) == Some(CAL_VERSIONED_CONTRACT)
        && valid_sha256(body.get("binary_sha256"))
}
pub async fn inspect_calibration(zip_bytes: Vec<u8>) -> Result<Value, ManagerError> {
    inspect_calibration_inner(zip_bytes, None).await
}
pub async fn inspect_calibration_versioned(zip_bytes: Vec<u8>, version: &str) -> Result<Value, ManagerError> {
    if cal_source_pin(version).is_none() { return Err(ManagerError::new(StatusCode::UNPROCESSABLE_ENTITY, "Versione CAL non ammessa")); }
    inspect_calibration_inner(zip_bytes, Some(version)).await
}
async fn inspect_calibration_inner(zip_bytes: Vec<u8>, version: Option<&str>) -> Result<Value, ManagerError> {
    if zip_bytes.is_empty() || zip_bytes.len() > 8 * 1024 * 1024 {
        return Err(ManagerError::new(StatusCode::PAYLOAD_TOO_LARGE, "Profilo ZIP oltre 8 MiB"));
    }
    let base = agent_origin()?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(4))
        .timeout(Duration::from_secs(55))
        .build()
        .map_err(|_| ManagerError::new(StatusCode::SERVICE_UNAVAILABLE, "Client Module Agent non disponibile"))?;
    let path = match version { Some(v) => format!("/internal/v1/calibration/versioned/{v}/inspect"), None => "/internal/v1/calibration/inspect".into() };
    let response = client.post(format!("{base}{path}"))
        .header(reqwest::header::CONTENT_TYPE, "application/zip")
        .body(zip_bytes)
        .send().await
        .map_err(|_| ManagerError::new(StatusCode::SERVICE_UNAVAILABLE, "Ispezione Calibration non raggiungibile o scaduta"))?;
    let status = response.status();
    if response.content_length().is_some_and(|length| length > 4 * 1024 * 1024 + 8192) {
        return Err(ManagerError::new(StatusCode::BAD_GATEWAY, "Risposta Calibration troppo grande"));
    }
    let response_bytes = response.bytes().await
        .map_err(|_| ManagerError::new(StatusCode::BAD_GATEWAY, "Risposta Calibration illeggibile"))?;
    if response_bytes.len() > 4 * 1024 * 1024 + 8192 {
        return Err(ManagerError::new(StatusCode::BAD_GATEWAY, "Risposta Calibration troppo grande"));
    }
    let body: Value = serde_json::from_slice(&response_bytes)
        .map_err(|_| ManagerError::new(StatusCode::BAD_GATEWAY, "Calibration non ha restituito JSON valido"))?;
    if !status.is_success() {
        return Err(ManagerError::new(
            StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY),
            body.get("error").and_then(Value::as_str).unwrap_or("Ispezione Calibration rifiutata"),
        ));
    }
    let declared_only = valid_calibration_payload(&body, version);
    if !declared_only {
        return Err(ManagerError::new(StatusCode::BAD_GATEWAY, "Provenienza o invarianti di sicurezza CAL-0.2 non validi"));
    }
    Ok(body)
}

pub fn valid_calibration_payload(body: &Value, version: Option<&str>) -> bool {
    let Some(report) = body.get("report") else { return false; };
    let identity = match version {
        Some(v) => versioned_identity(body, v),
        None => body.get("inspection_contract").and_then(Value::as_str) == Some("console.passive-calibration.v0.4b")
            && body.get("module_version").and_then(Value::as_str) == Some("0.2.0")
    };
    identity
        && body.get("actuation_enabled").and_then(Value::as_bool) == Some(false)
        && body.get("physical_calibration_certified").and_then(Value::as_bool) == Some(false)
        && body.get("module_id").and_then(Value::as_str) == Some("org.openrgd.calibration")
        && report.get("report_version").and_then(Value::as_str) == Some("0.2.0")
        && report.get("current_robot_position_observed").and_then(Value::as_bool) == Some(false)
        && report.get("physical_drift_evaluated").and_then(Value::as_bool) == Some(false)
        && report.get("claims_physical_calibration_certified").and_then(Value::as_bool) == Some(false)
        && report.get("export_preview").is_some_and(Value::is_null)
        && report.get("profile_id").is_some_and(Value::is_null)
        && report.get("profile_state").is_some_and(Value::is_null)
        && report.get("profile_binding").and_then(Value::as_str) == Some("no_profile")
        && report.get("coverage").and_then(|c| c.get("saved_evidence_fields")).and_then(Value::as_u64) == Some(0)
        && report.get("parameters").and_then(Value::as_array).is_some_and(|params| params.iter().all(|p|
            p.get("stored_measurements").and_then(Value::as_array).is_some_and(|m| m.is_empty())
            && matches!(p.get("coverage").and_then(Value::as_str), Some("absent" | "declared_only"))))
        && body.get("evidence_class").and_then(Value::as_str) == Some("declared_profile_only_not_physical_observation")
}

#[cfg(test)]
mod tests {
    use super::*;
    fn request(mode: &str, confirmation: &str) -> InstallRequest {
        InstallRequest {
            module_id: "org.openrgd.calibration".into(), version: "0.2.0".into(),
            mode: mode.into(), confirmation: confirmation.into(),
        }
    }
    #[test]
    fn versioned_calibration_response_rejects_mixed_identity_and_authority() {
        let report = serde_json::json!({
            "report_version":"0.2.0", "current_robot_position_observed":false,
            "physical_drift_evaluated":false, "claims_physical_calibration_certified":false,
            "export_preview":null, "profile_id":null, "profile_state":null, "profile_binding":"no_profile",
            "coverage":{"saved_evidence_fields":0}, "parameters":[]
        });
        let body = serde_json::json!({
            "inspection_contract":CAL_VERSIONED_CONTRACT,
            "module_id":"org.openrgd.calibration", "module_version":"0.2.1",
            "source_commit":cal_source_pin("0.2.1").unwrap(),
            "binary_sha256":format!("sha256:{}", "a".repeat(64)),
            "actuation_enabled":false,"physical_calibration_certified":false,
            "evidence_class":"declared_profile_only_not_physical_observation","report":report
        });
        assert!(valid_calibration_payload(&body, Some("0.2.1")));
        assert!(!valid_calibration_payload(&body, Some("0.2.0")));
        assert!(!valid_calibration_payload(&body, None));
        for (key,value) in [
            ("inspection_contract",serde_json::json!("console.passive-calibration.v0.4b")),
            ("source_commit",serde_json::json!(cal_source_pin("0.2.0").unwrap())),
            ("module_version",serde_json::json!("0.2.0")),
            ("binary_sha256",serde_json::json!("sha256:invalid")),
            ("actuation_enabled",serde_json::json!(true))
        ] {
            let mut bad=body.clone(); bad[key]=value;
            assert!(!valid_calibration_payload(&bad,Some("0.2.1")), "accepted bad {key}");
        }
        let mut legacy=body.clone();
        legacy["inspection_contract"]=serde_json::json!("console.passive-calibration.v0.4b");
        legacy["module_version"]=serde_json::json!("0.2.0");
        legacy.as_object_mut().unwrap().remove("source_commit");
        assert!(valid_calibration_payload(&legacy,None));
        assert!(!valid_calibration_payload(&legacy,Some("0.2.0")));
        assert!(!valid_calibration_payload(&legacy,Some("0.2.1")));
        let mut authority=body;
        authority["report"]["profile_binding"]=serde_json::json!("bound");
        assert!(!valid_calibration_payload(&authority,Some("0.2.1")));
    }

    #[test]
    fn requires_exact_operator_confirmation() {
        assert!(request("build", "yes").validate().is_err());
        assert!(request("build", "INSTALL org.openrgd.calibration@0.2.0 build").validate().is_ok());
    }
    #[test]
    fn refuses_unrecognized_install_actions() {
        assert!(request("exec", "INSTALL org.openrgd.calibration@0.2.0 exec").validate().is_err());
    }
    #[test]
    fn rejects_unsafe_module_ids() {
        let mut candidate = request("build", "INSTALL ../../escape@0.2.0 build");
        candidate.module_id = "../../escape".into();
        assert!(candidate.validate().is_err());
    }
}
