# Adds what Firebase's libraries (and PushService) need to the app manifest: python3 manifest.py app.xml out.xml lib-dir...
import sys, glob, xml.etree.ElementTree as ET
A = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', A)
name = lambda e: e.get(f'{{{A}}}name')
tree = ET.parse(sys.argv[1]); root = tree.getroot(); app = root.find('application'); pkg = root.get('package')
for d in sys.argv[3:]:
    lib = ET.fromstring(open(f'{d}/AndroidManifest.xml').read().replace('${applicationId}', pkg))
    for p in lib.findall('uses-permission'):
        if name(p) not in {name(x) for x in root.findall('uses-permission')}: root.insert(0, p)
    for part in lib.findall('application/*'):
        # Newer than the Android jar we link against, and optional.
        part.attrib.pop(f'{{{A}}}directBootAware', None)
        same = next((x for x in app.findall(part.tag) if name(x) == name(part)), None)
        if same is None: app.append(part); continue
        for child in part:
            if name(child) not in {name(x) for x in same}: same.append(child)
svc = ET.SubElement(app, 'service', {f'{{{A}}}name': 'ke.co.primegramx.aurorachat.PushService', f'{{{A}}}exported': 'false'})
ET.SubElement(ET.SubElement(svc, 'intent-filter'), 'action', {f'{{{A}}}name': 'com.google.firebase.MESSAGING_EVENT'})
tree.write(sys.argv[2], encoding='utf-8', xml_declaration=True)
