import type {ImportedModel} from './contracts.ts';

/** Presentation only: preserve the declared name, model ID and source digest. */
export function modelDisplayName(model:Pick<ImportedModel,'name'|'source_file'>):string {
  const name=model.name.trim();
  if(name&&name!=='Unnamed RGD model')return name;
  return model.source_file.trim().replace(/\.(zip|rgd)$/i,'').trim()||'Modello RGD senza nome';
}
export function suggestedRobotName(model:Pick<ImportedModel,'name'|'source_file'>):string {
  return Array.from(modelDisplayName(model).replace(/[\u0000-\u001f\u007f]/g,' ').trim()).slice(0,80).join('');
}
