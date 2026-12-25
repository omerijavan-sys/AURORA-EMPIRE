# Downloads Firebase Messaging and everything it needs from Google's and Maven Central into ./lib.
import re,sys,urllib.request,xml.etree.ElementTree as ET,os
REPOS=['https://dl.google.com/dl/android/maven2','https://repo1.maven.org/maven2','https://maven-central.storage-download.googleapis.com/maven2']
def get(path):
    for r in REPOS:
        try: return urllib.request.urlopen(f'{r}/{path}',timeout=40).read()
        except Exception: pass
    return None
def key(v): return [int(x) if x.isdigit() else 0 for x in re.split(r'[.\-]',v)]
want={}; poms={}; queue=[('com.google.firebase','firebase-messaging','24.1.2')]
while queue:
    g,a,v=queue.pop(0)
    if (g,a) in want and key(want[(g,a)])>=key(v): continue
    want[(g,a)]=v
    x=get(f"{g.replace('.','/')}/{a}/{v}/{a}-{v}.pom")
    if x is None: sys.exit(f'Could not download {g}:{a}:{v}. Run again.')
    root=ET.fromstring(re.sub(rb'\sxmlns="[^"]+"',b'',x,count=1))
    poms[(g,a,v)]=root.findtext('packaging') or 'jar'
    props={p.tag:p.text for p in root.findall('properties/*')}
    for d in root.findall('dependencies/dependency'):
        dg,da,dv=d.findtext('groupId'),d.findtext('artifactId'),d.findtext('version')
        if d.findtext('scope') in ('test','provided') or d.findtext('optional')=='true' or not dv: continue
        dv=dv.replace('${project.version}',v)
        dv=re.sub(r'\$\{(.+?)\}',lambda m:props.get(m.group(1),''),dv).strip('[]()').split(',')[0]
        dg=dg.replace('${project.groupId}',g)
        queue.append((dg,da,dv))
os.makedirs('lib',exist_ok=True)
for (g,a),v in sorted(want.items()):
    base=f"{g.replace('.','/')}/{a}/{v}/{a}-{v}"
    ext='aar' if poms.get((g,a,v))=='aar' else 'jar'
    data=get(base+'.'+ext) or get(base+('.jar' if ext=='aar' else '.aar'))
    if data is None: sys.exit(f'Could not download {g}:{a}:{v}. Run again.')
    open(f'lib/{g}__{a}__{v}.{ext}','wb').write(data)
