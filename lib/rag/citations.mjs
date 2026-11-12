// Structural checks only: these cannot establish whether a legal interpretation is correct.
const norm=value=>String(value).normalize('NFKC').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\u064b-\u065f\u0670ـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLowerCase();
const articlePattern=()=>/(?:المادة|الماده|المادتين|المادتان|المواد)\s*(?:رقم\s*)?[（(]?\s*([0-9٠-٩]+(?:\s*مكرر(?:ا)?(?:\s*[أ-ي])?|[أ-ي])?)(?:\s*[)）])?/gu;
const lawWords=value=>norm(value).replace(/(\d+)م/gu,'$1').match(/[\p{L}\p{N}]+/gu)?.filter(w=>!['قانون','القانون','بقانون','قرار','بشان','رقم','الماده','المصدر','لسنه','م','و','الفلسطيني','الفلسطينيه'].includes(w))||[];
function matchesLaw(label,row){
 const words=lawWords(label),actual=new Set(lawWords(row.law_name));
 const meaningful=words.filter(w=>!/^\d+$/.test(w));
 return meaningful.length>0&&words.every(w=>actual.has(w));
}
export function citationsSupported(text,rows){
 const refs=[...String(text).matchAll(articlePattern())];
 for(const ref of refs){
  // Also validate the remaining numbers in "المادتين (24) و(25)".
  let tail=text.slice(ref.index+ref[0].length),next;
  while((next=tail.match(/^\s*(?:و|،|,)\s*[（(]?\s*([0-9٠-٩]+(?:\s*مكرر(?:ا)?(?:\s*[أ-ي])?|[أ-ي])?)(?:\s*[)）])?/u))){
   if(!rows.some(r=>norm(r.article)===norm(next[1])))return false;
   tail=tail.slice(next[0].length);
  }
  const candidates=rows.filter(r=>norm(r.article)===norm(ref[1]));
  if(!candidates.length)return false;
  const before=text.lastIndexOf('[',ref.index),end=text.indexOf(']',ref.index);
  // A named citation must match the law as well as its article number.
  if(before>=0&&end>ref.index&&!text.slice(before,ref.index).includes(']')){
   const label=text.slice(before+1,ref.index).replace(/[—–\-\s]+$/u,'');
   if(label&&!candidates.some(r=>matchesLaw(label,r)))return false;
  }
 }
 // Numeric source references are checked too; never accept an invented source index.
 for(const m of String(text).matchAll(/\[\s*(?:المصدر\s*)?([0-9٠-٩]+)\s*\]/gu)){
  const n=Number(norm(m[1]));if(n<1||n>rows.length)return false;
 }
 return true;
}
