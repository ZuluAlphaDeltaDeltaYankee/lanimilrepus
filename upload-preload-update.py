"""Publish a verified shader-preload update in small pushes; deploy docs last."""
from pathlib import Path
import argparse,json,subprocess,time
parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--plan',action='store_true');args=parser.parse_args()
root=Path(__file__).resolve().parent
manifest=json.loads((root/'docs/parts-manifest.json').read_text());parts=sorted({part['path'] for row in manifest.values() for part in row['parts'] if part['path'].startswith('releases/shader-preload-')})
assert parts,'This folder does not contain the verified shader-preload release'
files=[root/'assets'/name for name in parts];assert all(p.is_file() and p.stat().st_size<=20_000_000 for p in files)
batches=[];batch=[];size=0
for path in files:
 if batch and size+path.stat().st_size>100_000_000:batches.append(batch);batch=[];size=0
 batch.append(path);size+=path.stat().st_size
if batch:batches.append(batch)
print('Shader preload update:',len(files),'new asset parts in',len(batches),'pushes; page/manifest published last.',flush=True)
if args.plan:raise SystemExit(0)
def git(*arguments,check=True,capture=False):
 result=subprocess.run(['git','-C',str(root),*arguments],check=False,capture_output=capture,text=True)
 if check and result.returncode:
  if capture:print(result.stderr)
  raise SystemExit('Git failed: '+' '.join(arguments)+'. Fix the error and rerun this script; completed batches are safe to resume.')
 return result
def push():
 for attempt in range(3):
  result=git('push','origin','main',check=False)
  if result.returncode==0:return
  remote=git('ls-remote','origin','refs/heads/main',check=False,capture=True)
  head=git('rev-parse','HEAD',capture=True).stdout.strip()
  if remote.returncode==0 and remote.stdout.split()[:1]==[head]:return
  if attempt<2:print('Push interrupted; retrying the same commit.',flush=True);time.sleep(5)
 raise SystemExit('Push failed. Rerun this script after fixing the reported Git connection/access error.')
assert git('diff','--cached','--quiet',check=False).returncode==0,'Commit or unstage other staged changes before using this updater'
git('fetch','origin','main');git('rebase','--autostash','origin/main');assert git('branch','--show-current',capture=True).stdout.strip()=='main'
push()
for index,batch in enumerate(batches,1):
 print('Uploading shader preload asset batch',index,'of',len(batches),flush=True)
 git('add','--',*[p.relative_to(root).as_posix() for p in batch])
 staged=git('diff','--cached','--quiet',check=False)
 if staged.returncode==1:git('commit','-m',f'Upload shader preload runtime parts {index}/{len(batches)}')
 elif staged.returncode:raise SystemExit('Cannot inspect staged files')
 push()
git('add','--','docs/index.html','docs/game-page.js','docs/game-shader-prewarm.js','docs/scene-loading-gate.js','docs/loading-intro.js','docs/parts-loader.js','docs/parts-manifest.json','docs/Build/WebGLFinalQualityBuild.json','docs/Build/UnityLoader.js','docs/browser-lightmap-encoding.js','docs/browser-output-compatibility.js','docs/browser-projector-compatibility.js','package-verification.json','upload-preload-update.py')
staged=git('diff','--cached','--quiet',check=False)
if staged.returncode==1:git('commit','-m','Preload game shader collections during startup after runtime parts are available')
elif staged.returncode:raise SystemExit('Cannot inspect staged files')
push();print('Update uploaded. Wait for GitHub Pages to deploy, then hard-refresh the game.',flush=True)
