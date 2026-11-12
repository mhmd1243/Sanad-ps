import {writeFile,mkdir} from 'node:fs/promises';
const base='http://127.0.0.1:4173';
const home=await fetch(base),html=await home.text();
const report={as_of:'2026-10-30',target:'Local saved desktop copy; not a public Vercel deployment',root_status:home.status,headers:Object.fromEntries(home.headers),policy_asset_status:(await fetch(base+'/policy.mjs')).status,private_config_status:(await fetch(base+'/package.json')).status,post_status:(await fetch(base,{method:'POST',body:'synthetic-test-no-personal-data'})).status,csp_meta_present:html.includes('form-action &#x27;none&#x27;')};
report.passed=report.root_status===200&&report.policy_asset_status===200&&report.private_config_status===404&&report.post_status===405&&report.csp_meta_present&&report.headers['content-security-policy'].includes("form-action 'none'");
await mkdir(new URL('../reports/',import.meta.url),{recursive:true});await writeFile(new URL('../reports/http-live.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,root_status:report.root_status,post_status:report.post_status,private_config_status:report.private_config_status}));if(!report.passed)process.exitCode=1;
