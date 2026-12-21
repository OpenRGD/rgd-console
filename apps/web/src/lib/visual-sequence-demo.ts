/** Fixed tutorial traces computed by the exact pinned owner in offline CI. */
import bundle from '../fixtures/visual-sequence-demos.synthetic.json';
import {parseDirectorTimeline} from './visual-director-timeline.ts';
import type {LessonId} from './visual-sequence-author.ts';
export const DEMO_SCOPE='preview-demo';
const OWNER='1cd2d4ba5b86dba428a89e18b1e31317db82cc6b';
export function loadLessonDemo(id:LessonId){
 if(bundle.schema_version!=='console.visual.sequence-lesson-demos.v0.1-candidate'||
    bundle.owner_commit!==OWNER||bundle.robot_id!==DEMO_SCOPE)
    throw new Error('Unexpected demo provenance');
 // A demo is explicitly independent from the selected declared robot scope.
 // Never re-scope a generated result or accept it as an external import.
 return parseDirectorTimeline(structuredClone(bundle.traces[id]),DEMO_SCOPE);
}
