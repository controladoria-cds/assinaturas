"""Gera termos-extensao.zip e versao.json a partir desta pasta. Rode depois de mudar a versao no manifest.json e faca commit + push."""
import json, os, zipfile
os.chdir(os.path.dirname(os.path.abspath(__file__)))
ARQ = ['manifest.json', 'background.js', 'content.js', 'app.js', 'atualizar.js', 'popup.html', 'popup.js']
v = json.load(open('manifest.json', encoding='utf-8'))['version']
with zipfile.ZipFile('termos-extensao.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for a in ARQ: z.write(a)
json.dump({'versao': v, 'arquivos': ARQ, 'zip': 'termos-extensao.zip'}, open('versao.json', 'w', encoding='utf-8'), indent=2)
print('versao', v, '->', 'termos-extensao.zip + versao.json')
