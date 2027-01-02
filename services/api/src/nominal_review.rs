//! Optional, read-only host attachment for Body. The host chooses one exact private
//! offline file and its separate pin. No archive interpretation or persistence here.
use crate::model::{RobotKind, Workspace};
use crate::model_import::MAX_UPLOAD_BYTES;
use crate::state::AppState;
use serde::Deserialize;

use sha2::{Digest, Sha256};
use std::path::Path;
use tokio::io::AsyncReadExt;

const MAX_REPORT: usize = 256 * 1024;
const MAX_WORKSPACE: usize = 4 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Review {
    schema: String,
    core_commit: String,
    authority: String,
    review_required: bool,
    physical_pose_verified: bool,
    status: String,
    instance_id: String,
    model_id: String,
    archive_sha256: String,
    model_response_sha256: String,
    robot_response_sha256: String,
    stored: Counts,
    layout: String,
    integrity: String,
    diagnostics: Vec<String>,
    coverage: Coverage,
    view: View,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Counts {
    links: usize,
    joints: usize,
}

// Allow only the reduced review shape on the wire. Body independently checks the
// graph, finite coordinate budget, type-specific units and missing evidence.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Coverage {
    links: usize,
    joints: usize,
    origin_xyz_m: usize,
    origin_rpy_rad: usize,
    position: usize,
    axis_xyz: usize,
    mass: usize,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct View {
    display_label: Option<String>,
    links: Vec<Link>,
    joints: Vec<Joint>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Link {
    id: String,
    mass_kg: Option<f64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Joint {
    id: String,
    joint_type: String,
    parent_link: String,
    child_link: String,
    origin_xyz_m: [f64; 3],
    origin_rpy_rad: [f64; 3],
    axis_xyz: Option<[f64; 3]>,
    position: Option<Position>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Position {
    unit: String,
    lower: Option<f64>,
    upper: Option<f64>,
}

impl View {
    fn complete(&self, c: &Coverage) -> bool {
        let text = |s: &str| !s.trim().is_empty() && s.chars().count() <= 256;
        let mut links = std::collections::HashSet::new();
        let mut joints = std::collections::HashSet::new();
        (1..=511).contains(&c.joints)
            && c.links == c.joints + 1
            && self.links.len() == c.links
            && self.joints.len() == c.joints
            && c.origin_xyz_m == c.joints
            && c.origin_rpy_rad == c.joints
            && self.display_label.as_deref().is_none_or(text)
            && self
                .links
                .iter()
                .all(|l| text(&l.id) && links.insert(&l.id) && l.mass_kg.is_none_or(|m| m >= 0.0))
            && self.links.iter().filter(|l| l.mass_kg.is_some()).count() == c.mass
            && self.joints.iter().filter(|j| j.position.is_some()).count() == c.position
            && self.joints.iter().filter(|j| j.axis_xyz.is_some()).count() == c.axis_xyz
            && self.joints.iter().all(|j| {
                text(&j.id)
                    && joints.insert(&j.id)
                    && links.contains(&j.parent_link)
                    && links.contains(&j.child_link)
                    && j.origin_xyz_m
                        .iter()
                        .chain(&j.origin_rpy_rad)
                        .all(|n| n.is_finite())
                    && if j.joint_type == "FIXED" {
                        j.axis_xyz.is_none() && j.position.is_none()
                    } else {
                        matches!(
                            j.joint_type.as_str(),
                            "CONTINUOUS" | "REVOLUTE" | "PRISMATIC"
                        ) && j
                            .axis_xyz
                            .is_some_and(|axis| axis.iter().any(|n| *n != 0.0))
                            && j.position.as_ref().is_none_or(|p| {
                                matches!(
                                    (j.joint_type.as_str(), p.unit.as_str()),
                                    ("REVOLUTE", "rad") | ("PRISMATIC", "m")
                                ) && (p.lower.is_some() || p.upper.is_some())
                                    && p.lower.zip(p.upper).is_none_or(|(lo, hi)| lo <= hi)
                            })
                    }
            })
    }
}

fn sha(raw: &[u8]) -> String {
    format!("sha256:{:x}", Sha256::digest(raw))
}

async fn bounded(path: &Path, max: usize) -> Option<Vec<u8>> {
    let meta = tokio::fs::symlink_metadata(path).await.ok()?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > max as u64 {
        return None;
    }
    let file = tokio::fs::File::open(path).await.ok()?;
    let mut raw = Vec::new();
    file.take(max as u64 + 1).read_to_end(&mut raw).await.ok()?;
    (raw.len() == meta.len() as usize).then_some(raw)
}

impl Review {
    fn bound(&self, workspace: &Workspace) -> Option<()> {
        let mut instances = workspace.instances.iter().filter(|r| {
            r.id == self.instance_id || r.rgd_model_id.as_ref() == Some(&self.model_id)
        });
        let mut models = workspace
            .models
            .iter()
            .filter(|m| m.model_id == self.model_id || m.source_sha256 == self.archive_sha256);
        let robot = instances.next()?;
        let model = models.next()?;
        if instances.next().is_some()
            || models.next().is_some()
            || workspace.workspace_version != "console.workspace.v1"
            || robot.id != self.instance_id
            || robot.kind != RobotKind::Physical
            || robot.adapter_id != "console.unbound.v1"
            || robot.rgd_model_id.as_ref() != Some(&self.model_id)
            || model.model_id != self.model_id
            || model.source_sha256 != self.archive_sha256
            || model.source_format != "openrgd-source-profile-zip"
            || model.integrity_state != "canonical_not_verified"
            || self.stored.links != model.links.len()
            || self.stored.joints != model.joints.len()
            || sha(&serde_json::to_vec(robot).ok()?) != self.robot_response_sha256
            || sha(&serde_json::to_vec(model).ok()?) != self.model_response_sha256
        {
            return None;
        }
        match self.layout.as_str() {
            "LEGACY_SPLIT" if model.links.is_empty() && model.joints.is_empty() => Some(()),
            "DESCRIPTION_MAP" if !model.links.is_empty() && !model.joints.is_empty() => Some(()),
            _ => None,
        }
    }

    fn eligible(&self, id: &str) -> bool {
        let number = id.strip_prefix("instance-").unwrap_or("");
        let digest = self.archive_sha256.strip_prefix("sha256:").unwrap_or("");
        self.schema == "console.foundation-review.v0.1-candidate"
            && self.core_commit == "6eab1ded1f336e7e4b881f933f30db6143df0f4b"
            && self.status == "INTERPRETED_NOMINAL"
            && self.authority == "SOURCE_ONLY"
            && self.review_required
            && !self.physical_pose_verified
            && matches!(
                self.integrity.as_str(),
                "UNSEALED_OR_LEGACY" | "NO_MANIFEST" | "V1_MATCH"
            )
            && self
                .diagnostics
                .iter()
                .all(|d| matches!(d.as_str(), "FIXED_AXIS_IGNORED" | "LEGACY_LIMITS_WITHHELD"))
            && id == self.instance_id
            && (4..=20).contains(&number.len())
            && number.bytes().all(|b| b.is_ascii_digit())
            && digest.len() == 64
            && digest
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
            && self.model_id == format!("rgd-{}", &digest[..20])
            && self.view.complete(&self.coverage)
    }
}

/// No path comes from the request. Recheck the archive and both snapshots on every open.
/// Trusted stable host directories, API's single registry writer and read-only review mount.
pub async fn read(state: &AppState, id: &str, path: &Path, pin: &str) -> Option<Vec<u8>> {
    if !path.is_absolute() {
        return None;
    }
    let raw = bounded(path, MAX_REPORT).await?;
    if sha(&raw) != pin {
        return None;
    }
    let review: Review = serde_json::from_slice(&raw).ok()?;
    if !review.eligible(id)
        || state
            .robots
            .iter()
            .any(|r| r.id == id || r.rgd_model_id.as_ref() == Some(&review.model_id))
    {
        return None;
    }
    let imports = state.data_dir.join("imports");
    if !tokio::fs::symlink_metadata(&imports).await.ok()?.is_dir() {
        return None;
    }
    let archive = imports.join(format!("{}.zip", review.model_id));
    let bytes = bounded(&archive, MAX_UPLOAD_BYTES).await?;
    if sha(&bytes) != review.archive_sha256 {
        return None;
    }
    // Serialize the short snapshot check with import/registration; never hold across client IO.
    let _serial = state.write_serial.lock().await;
    let disk = bounded(&state.data_dir.join("workspace.json"), MAX_WORKSPACE).await?;
    review.bound(&serde_json::from_slice(&disk).ok()?)?;
    review.bound(&*state.workspace.read().await)?;
    Some(raw)
}
