# The strings Firebase reads at start-up, from the Android app's google-services.json: python3 values.py json package out.xml
import sys, json
from xml.sax.saxutils import escape
data = json.load(open(sys.argv[1])); pkg = sys.argv[2]
client = next((c for c in data['client'] if c['client_info']['android_client_info']['package_name'] == pkg), None)
if client is None: sys.exit(f'google-services.json has no Android app with the id {pkg}. Add it in the Firebase console and download the file again.')
v = {'google_app_id': client['client_info']['mobilesdk_app_id'], 'google_api_key': client['api_key'][0]['current_key'],
     'gcm_defaultSenderId': data['project_info']['project_number'], 'project_id': data['project_info']['project_id']}
open(sys.argv[3], 'w').write('<resources>\n' + ''.join(f'  <string name="{k}" translatable="false">{escape(x)}</string>\n' for k, x in v.items()) + '</resources>\n')
