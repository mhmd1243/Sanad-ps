import {cp,mkdir,rm,readFile,readdir,lstat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';import path from 'node:path';
import {expandCorpus,needsTextReview} from '../public/policy.mjs';
const root=new URL('../',import.meta.url),dist=new URL('dist/',root);
const rows=expandCorpus(JSON.parse(await readFile(new URL('public/data/articles.json',root),'utf8')));
const manifest=JSON.parse(await readFile(new URL('rag/index/manifest.json',root),'utf8'));
if(rows.length!==manifest.articles)throw Error('Browser data and RAG index were built from different CSV versions; run python3 rag/build_index.py');
const allowed=new Set(['.html','.css','.mjs','.svg','.woff2','.json','.txt','.png']);
async function checkPublic(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const u=new URL(encodeURIComponent(entry.name)+(entry.isDirectory()?'/':''),directory),info=await lstat(u);if(info.isSymbolicLink()||entry.name.startsWith('.'))throw Error('Unsafe public entry');if(info.isDirectory())await checkPublic(u);else if(!info.isFile()||!allowed.has(path.extname(entry.name)))throw Error('Unexpected public file type');}}
await checkPublic(new URL('public/',root));
const relative=path.relative(fileURLToPath(root),fileURLToPath(dist));if(relative!=='dist')throw Error('Unexpected build destination');
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});await cp(new URL('public/',root),dist,{recursive:true});
console.log(`Built static site: ${rows.length} source records, ${rows.filter(r=>!needsTextReview(r)).length} eligible for search.`);
