"""Upload the doorway glass correction; existing game asset parts are reused."""
from pathlib import Path
import subprocess,argparse
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--plan',action='store_true');args=p.parse_args()
root=Path(__file__).resolve().parent
files=['docs/index.html','docs/browser-portal-compatibility.js','upload-portal-update.py','PORTAL-FIX.txt']
assert all((root/f).is_file() for f in files)
print('Portal update:',len(files),'small files;',sum((root/f).stat().st_size for f in files),'bytes. No game asset parts are uploaded.',flush=True)
if args.plan:raise SystemExit(0)
def git(*args,check=True):
 result=subprocess.run(['git','-C',str(root),*args],check=False)
 if check and result.returncode:raise SystemExit('Git failed. Fix the reported error and rerun this helper; do not force-push.')
 return result.returncode
assert git('diff','--cached','--quiet',check=False)==0,'Commit or unstage other staged changes first'
git('fetch','origin','main');git('rebase','--autostash','origin/main');git('add','--',*files)
code=git('diff','--cached','--quiet',check=False)
if code==1:git('commit','-m','Correct inverted WebGL doorway glass sampling')
elif code:raise SystemExit('Cannot inspect staged changes')
git('push','origin','main');print('Uploaded. Wait for GitHub Pages to deploy, then hard-refresh the page once.',flush=True)
