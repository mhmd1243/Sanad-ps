// Brute-force cosine search over int8 vectors: ~2,300 × 384 multiply-adds, a few milliseconds per query.
// No vector database is needed at this size, which keeps the Vercel function small and stateless.
export function denseScores(vectors,query,allow){
 const {data,dim,scale}=vectors,out=[];
 for(let i=0,off=0;off<data.length;i++,off+=dim){
  if(allow&&!allow(i))continue;
  let s=0;for(let j=0;j<dim;j++)s+=data[off+j]*query[j];
  out.push({i,score:s/scale});
 }
 return out.sort((a,b)=>b.score-a.score);
}
