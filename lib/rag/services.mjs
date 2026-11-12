// Reporting channels (system prompt §8). Only published channels from rag/services.jsonl are ever shown;
// none were tested by submitting a complaint, and the answer must say so.
import {readFile} from 'node:fs/promises';
let cached;
export function loadServices(){return cached??=readFile(new URL('../../rag/services.jsonl',import.meta.url),'utf8')
 .then(t=>t.split('\n').filter(l=>l.trim()).map(l=>JSON.parse(l))).catch(e=>{cached=undefined;throw e;});}
const HELP=['helpline-emergency','helpline-child-121','helpline-sawa-164'];
const BY_LOCATION={
 west_bank:[...HELP,'reporting-education','reporting-prosecution-role'],
 gaza:[...HELP,'reporting-gaza-moiregistry','reporting-gaza-prosecution','reporting-prosecution-role'],
 other:[...HELP,'helpline-sawa-jerusalem','reporting-prosecution-role'],
 unknown:[...HELP,'helpline-sawa-jerusalem','reporting-education','reporting-prosecution-role','reporting-gaza-moiregistry','reporting-gaza-prosecution']
};
export async function servicesFor(location,{facts}={}){
 const all=await loadServices(),ids=BY_LOCATION[location]??BY_LOCATION.unknown;
 return ids.map(id=>all.find(s=>s.id===id)).filter(Boolean).filter(s=>!facts||!s.institution_types||s.institution_types.includes(facts.institution));
}
