#!/bin/bash
# build gas/Index.html from the web app (run from repo root: bash gas/build.sh)
set -e
R=$(cd "$(dirname "$0")/.." && pwd); W=/tmp/gasbuild
rm -rf $W && mkdir -p $W && cp -r $R/assets $W/assets && cp -r $R/gas $W/gas
cd $W
# patch app.js: no demo mode, supabase client replaced by shim, fonts from shim
sed -i '1s/.*/const DEMO = false;/' assets/app.js
sed -i '2s/.*/import { createClient } from "..\/gas\/gas.js";/' assets/app.js
sed -i 's#url(assets/fonts/THSarabunNew-webfont.woff)#url(${window.__F.r})#; s#url(assets/fonts/THSarabunNew_bold-webfont.woff)#url(${window.__F.b})#; s#url(assets/fonts/THSarabunNew_italic-webfont.woff)#url(${window.__F.i})#; s#url(assets/fonts/THSarabunNew_bolditalic-webfont.woff)#url(${window.__F.bi})#' assets/app.js
sed -i 's#"gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"#"gemini-3.6-flash", "gemini-3.8-flash"#' assets/app.js
sed -i 's#st.ai_model ?? "gemini-2.5-flash"#(/^gemini-2\\.5/.test(st.ai_model || "") ? "gemini-3.7-flash" : (st.ai_model || "gemini-3.7-flash"))#' assets/app.js
sed -i 's#\$("\#sModel").value.trim() || "gemini-2.5-flash"#$("\#sModel").value.trim() || "gemini-3.7-flash"#' assets/app.js
sed -i 's#ยังไม่ได้ตั้งคีย์ OPENAI_API_KEY ใน Supabase#ยังไม่ได้ใส่คีย์ OpenAI ที่หน้าตั้งค่า (การ์ดคีย์ OpenAI)#g' assets/app.js
sed -i 's#navigator.serviceWorker.register("sw.js")#Promise.resolve()#' assets/app.js
sed -i 's#^  \${refCard()}$#  ${refCard()}\n  ${window.__driveCard?.() ?? ""}\n  ${window.__oaCard?.() ?? ""}#' assets/app.js
sed -i 's#\$("\#t7").innerHTML = `$#$("\#t7").innerHTML = `${window.__needCard?.() ?? ""}#' assets/app.js
sed -i 's#^async function fetchOfficial(subject, grade, curriculum) {$#async function fetchOfficial(subject, grade, curriculum) {\n  if (window.__extractCurr) { const x = await window.__extractCurr(subject, grade, curriculum); if (x) return { standards: x.standards, indicators: x.indicators, expect: null }; }#' assets/app.js
echo 'window.__S = S;' >> assets/app.js
/tmp/eb/node_modules/.bin/esbuild gas/entry.js --bundle --format=esm --charset=utf8 --minify-whitespace --loader:.woff=dataurl --loader:.json=json '--external:https://*' --outfile=out.js --log-level=warning
node -e '
const fs=require("fs");
let html=fs.readFileSync("'$R'/index.html","utf8");
const css=fs.readFileSync("assets/app.css","utf8");
let js=fs.readFileSync("out.js","utf8").replace(/<\/script/gi,"<\\/script");
html=html.replace(/<link rel="manifest"[^>]*>\n?/,"").replace(/<link rel="icon"[^>]*>\n?/,"")
 .replace(/<link rel="stylesheet" href="assets\/app.css[^>]*>/,()=>"<style id=\"appcss\">"+css+"</style>")
 .replace(/<script src="assets\/config.js"><\/script>\n?/,"")
 .replace(/<script type="module" src="assets\/app.js[^>]*><\/script>/,()=>"<script type=\"module\">"+js+"</script>");
html=html.replace("<head>","<head>\n<base target=\"_top\">");
fs.writeFileSync("'$R'/gas/Index.html",html);
console.log("Index.html",html.length);'
