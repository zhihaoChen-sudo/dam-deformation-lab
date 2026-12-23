import {spawnSync} from 'node:child_process';
const files=['verify','imports','render','environment','environment-render','series-window','single-results','cleaning','single-cleaning','spatial'];
for(const name of files){const r=spawnSync(process.execPath,['tests/'+name+'.mjs'],{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);}
console.log('PASS all current numerical, import, prediction-detail and chart checks.');
