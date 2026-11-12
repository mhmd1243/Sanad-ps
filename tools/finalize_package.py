from pathlib import Path
import hashlib,json,zipfile
root=Path(__file__).resolve().parents[1]
allowed={'public','api','lib','rag','data','tools','tests','notebooks','docs','reports','brand'}
manifest=[]
for p in sorted(root.rglob('*')):
    if not p.is_file():continue
    rel=p.relative_to(root)
    if p.name in {'FILE_MANIFEST.json','SHA256SUMS.txt'}:continue
    if len(rel.parts)>1 and rel.parts[0] not in allowed:continue
    if any(part in {'node_modules','__pycache__','.git','.vercel'} for part in rel.parts):continue
    if (p.name.startswith('.env') and p.name!='.env.example') or p.suffix.lower() in {'.zip','.bak','.log','.tmp','.pyc'}:continue
    manifest.append({'path':rel.as_posix(),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
# The manifest and checksums go into the zip only, so the project folder itself stays clean.
archive=root.parent/(root.name+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for entry in manifest:z.write(root/entry['path'],root.name+'/'+entry['path'])
    z.writestr(root.name+'/FILE_MANIFEST.json',json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    z.writestr(root.name+'/SHA256SUMS.txt',''.join(r['sha256']+'  '+r['path']+'\n' for r in manifest))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    for entry in manifest:
        assert hashlib.sha256(z.read(root.name+'/'+entry['path'])).hexdigest()==entry['sha256'],entry['path']
print(json.dumps({'folder':str(root),'archive':str(archive),'verified_files':len(manifest),'zip_sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'all_hashes_match':True},ensure_ascii=False))
