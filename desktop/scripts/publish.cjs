// Keep one public app path. Build products and backups stay outside Spotlight.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../../..');
const target=path.join(root,'outputs/RailNet.app');
const build=path.join(root,'work/packaged.noindex/RailNet-darwin-arm64/RailNet.app');
const ls='/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
const dryRun=process.argv.includes('--dry-run');
const source=process.argv.includes('--check-current')?target:build;
const run=(cmd,args)=>execFileSync(cmd,args,{stdio:'pipe'}).toString().trim();
function version(app){return run('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw',path.join(app,'Contents/Info.plist')]);}
function compare(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);if([...x,...y].some(n=>!Number.isInteger(n)))throw Error('Unsupported version format');for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d;}return 0;}
try{
 if(process.platform!=='darwin')throw Error('Publishing requires macOS.');
 if(!fs.existsSync(source))throw Error('Build missing. Run npm run package first.');
 const next=version(source),current=fs.existsSync(target)?version(target):null;
 if(current&&compare(next,current)<0)throw Error(`Refusing downgrade from ${current} to ${next}.`);
 if(dryRun){run('/usr/bin/codesign',['--verify','--deep','--strict',source]);console.log(`Checked ${next}. Only public app path: ${target}. No changes made.`);process.exit(0);}
 if(source===target)throw Error('--check-current is only supported with --dry-run.');
 const processes=spawnSync('/usr/bin/pgrep',['-f',target+'/Contents/'],{encoding:'utf8'});
 if(processes.status!==1)throw Error('RailNet is running or process state could not be checked. Use RailNet → Beenden before publishing. No update applied.');
 const releases=path.join(root,'work/releases.noindex');fs.mkdirSync(releases,{recursive:true});
 const stage=fs.mkdtempSync(path.join(releases,'publish-'));
 const prepared=path.join(stage,'RailNet.app');
 run('/usr/bin/ditto',[source,prepared]);
 run('/usr/bin/codesign',['--force','--deep','--sign','-',prepared]);
 run('/usr/bin/codesign',['--verify','--deep','--strict',prepared]);
 if(current){
  const archive=path.join(stage,`RailNet-${current}.zip`);
  run('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',target,archive]);
  run('/usr/bin/unzip',['-tq',archive]);
  run(ls,['-u',target]);
  fs.renameSync(target,path.join(stage,'previous.app'));
 }
 try{fs.renameSync(prepared,target);}catch(error){const old=path.join(stage,'previous.app');if(fs.existsSync(old))fs.renameSync(old,target);throw error;}
 const unregister=spawnSync(ls,['-u',source],{encoding:'utf8'});if(unregister.status!==0&&!String(unregister.stdout+unregister.stderr).includes('-10814'))throw Error('Build registration cleanup failed');run(ls,['-f',target]);
 const old=path.join(stage,'previous.app');if(fs.existsSync(old))fs.rmSync(old,{recursive:true});
 // The verified ZIP is the recoverable backup; it cannot launch as another app.
 console.log(`Published RailNet ${next}: ${target}`);
}catch(error){console.error(error.message);process.exitCode=1;}
