"""Run manually: python upload-in-batches.py https://github.com/OWNER/REPO.git

Creates a new local repository and pushes sequential small commits. It never
publishes Pages settings or rewrites an existing repository or remote history.
"""
import argparse
from pathlib import Path
import re,shutil,subprocess

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('remote',help='An empty public GitHub repository HTTPS URL')
parser.add_argument('--resume',action='store_true',help='Continue an interrupted upload created by this helper')
parser.add_argument('--plan',action='store_true',help='List batches without creating a repository or uploading')
args=parser.parse_args();root=Path(__file__).resolve().parent
assert re.fullmatch(r'https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(?:\.git)?',args.remote),'Use a GitHub repository HTTPS URL'
assert (root/'docs/index.html').exists() and (root/'assets').is_dir(),'Run from the completed game folder'
assert (root/'package-verification.json').exists(),'Package verification is missing; do not upload an unfinished folder'
files=sorted((p for p in root.rglob('*') if p.is_file() and '.git' not in p.relative_to(root).parts and '__pycache__' not in p.relative_to(root).parts and p.suffix != '.pyc'),key=lambda p:('assets' not in p.relative_to(root).parts,p.relative_to(root).as_posix()))
batches=[];current=[];size=0
for path in files:
 length=path.stat().st_size
 assert length<=25_000_000,path
 if current and size+length>100_000_000:batches.append((current,size));current=[];size=0
 current.append(path);size+=length
if current:batches.append((current,size))
print('Upload plan:',len(files),'files in',len(batches),'batches')
for index,(batch,size) in enumerate(batches,1):print('Batch',index,':',len(batch),'files;',size,'bytes')
if args.plan:raise SystemExit(0)
assert shutil.which('git'),'Install Git or GitHub Desktop first, then rerun from a terminal with Git on PATH'
def git(*arguments,check=True,capture=False):
 result=subprocess.run(['git','-C',str(root),*arguments],check=False,text=True,capture_output=capture)
 if check and result.returncode:
  if capture and result.stderr:print(result.stderr.strip())
  raise SystemExit('Git could not complete: '+' '.join(arguments)+'. Resolve the error above, then rerun with --resume.')
 return result
marker=root/'.git/quality-upload-remote'
if (root/'.git').exists():
 assert args.resume and marker.exists() and marker.read_text()==args.remote,'Existing repository: use --resume only for an upload started by this helper'
 assert git('branch','--show-current',capture=True).stdout.strip()=='main','Switch back to this upload repository main branch before resuming'
else:
 assert not args.resume,'There is no upload to resume'
 git('init','-b','main');git('remote','add','origin',args.remote);marker.write_text(args.remote)
if git('rev-parse','--verify','HEAD',check=False,capture=True).returncode:
 # Also validate a resumed setup that stopped before its first commit.
 assert not git('ls-remote','origin',capture=True).stdout.strip(),'Use an empty remote repository; this helper does not overwrite existing history'
for index,(batch,size) in enumerate(batches,1):
 for offset in range(0,len(batch),50):git('add','--',*[p.relative_to(root).as_posix() for p in batch[offset:offset+50]])
 changed=git('diff','--cached','--quiet',check=False)
 if changed.returncode==1:git('commit','-m',f'Upload original game assets, batch {index} of {len(batches)}')
 elif changed.returncode:raise RuntimeError('Cannot inspect staged files')
 # Push every commit individually, keeping each request below the push limit.
 git('push','-u','origin','main')
print('Uploaded. In GitHub Settings > Pages select main and /docs.')
