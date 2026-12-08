"use strict";
function audioConfig(v={}) {
 const n=Number(v.rate), r=Number(v.repeats);
 return {locale:["es-ES","es-MX"].includes(v.locale)?v.locale:"es-ES",rate:Number.isFinite(n)&&n>=.5&&n<=1.5?n:.85,repeats:[1,2,3].includes(r)?r:1,voiceURI:typeof v.voiceURI==="string"?v.voiceURI:"",auto:v.auto===true,examples:v.examples!==false};
}

function chooseVoice(voices,locale,uri="") {
 const exact=voices.filter(v=>v.lang.toLowerCase().replace(/_/g,"-")===locale.toLowerCase());
 return exact.find(v=>v.voiceURI===uri)||exact.find(v=>v.localService)||exact[0]||null;
}

function makeSpeaker(synth,Utterance,notify){
 let token=0, current=null;
 function stop(){token++;current=null;if(synth)synth.cancel()}
 function speak(text,raw){
  stop();const cfg=audioConfig(raw);
  if(!synth||!Utterance){notify("Синтез речи недоступен в этом браузере.");return false}
  if(!text)return false;
  const voices=synth.getVoices(),voice=chooseVoice(voices,cfg.locale,cfg.voiceURI);
  if(!voice&&voices.length){notify("Голос "+cfg.locale+" не найден. Выберите доступный регион или установите системный голос.");return false}
  const run=token;let left=cfg.repeats;
  function next(){if(run!==token)return;const u=new Utterance(text);current=u;u.lang=cfg.locale;u.rate=cfg.rate;if(voice)u.voice=voice;u.onend=()=>{if(run!==token)return;if(--left>0)next();else{current=null;notify("Воспроизведение завершено.")}};u.onerror=e=>{if(run!==token)return;current=null;notify("Не удалось воспроизвести: "+(e.error||"ошибка синтеза"))};synth.speak(u)}
  notify("Воспроизведение · "+cfg.locale+(voice?" · "+voice.name:""));next();return true;
 }
 return {speak,stop};
}

const AUDIO_KEY="lalepro.audio.v1";
let audio=audioConfig(),speechReady=false;
const speechSupported=typeof window.speechSynthesis!=="undefined"&&typeof window.SpeechSynthesisUtterance!=="undefined";
const speaker=makeSpeaker(speechSupported?window.speechSynthesis:null,speechSupported?window.SpeechSynthesisUtterance:null,msg=>{document.getElementById("voiceInfo").textContent=msg;document.getElementById("lessonAudioInfo").textContent=msg});
function syncVoices(selected=audio.voiceURI){
 const select=document.getElementById("voiceChoice"),locale=document.getElementById("voiceLocale").value;
 select.replaceChildren(new Option("Автоматически",""));
 if(!speechSupported)return;
 for(const v of speechSynthesis.getVoices().filter(v=>v.lang.toLowerCase().replace(/_/g,"-")===locale.toLowerCase()))select.add(new Option(v.name+(v.localService?" · локальный":""),v.voiceURI));
 select.value=Array.from(select.options).some(o=>o.value===selected)?selected:"";
}
function readAudioForm(){return audioConfig({locale:$("voiceLocale").value,rate:$("voiceRate").value,repeats:$("voiceRepeats").value,voiceURI:$("voiceChoice").value,auto:$("voiceAuto").checked,examples:$("voiceExamples").checked})}
function initAudio(){
 try{audio=audioConfig(JSON.parse(localStorage.getItem(AUDIO_KEY)||"{}"))}catch(e){audio=audioConfig()}
 $("voiceLocale").value=audio.locale;$("voiceRate").value=audio.rate;$("voiceRepeats").value=audio.repeats;$("voiceAuto").checked=audio.auto;$("voiceExamples").checked=audio.examples;syncVoices();
 $("voiceLocale").onchange=()=>syncVoices("");
 if(speechSupported)speechSynthesis.addEventListener("voiceschanged",()=>syncVoices($("voiceChoice").value||audio.voiceURI));
 else $("voiceInfo").textContent="Системный синтез речи недоступен.";
 $("voiceTest").onclick=()=>{speechReady=speaker.speak("Hola, buenos días.",readAudioForm())};
 $("voiceSave").onclick=guard(()=>{audio=readAudioForm();localStorage.setItem(AUDIO_KEY,JSON.stringify(audio));$("voiceInfo").textContent="Настройки звука сохранены."});
 $("speakWord").onclick=()=>playCard(false);$("speakExample").onclick=()=>playCard(true);$("stopSpeech").onclick=()=>speaker.stop();
}
function currentAudioCard(){const t=active?.queue[0];return t?{t,c:cards.cards.find(x=>x.id===t.card_id)}:null}
function playCard(example){
 const x=currentAudioCard();if(!x||!x.c)return;
 if(x.t.direction==="ru-es"&&!active.flipped)return;
 if(example&&(!active.flipped||!active.s.show_examples||!audio.examples))return;
 speechReady=speaker.speak(example?x.c.examples?.[0]?.text:x.c.text,audio)||speechReady;
}
function audioCardChanged(){
 speaker.stop();$("lessonAudioInfo").textContent="";const x=currentAudioCard();
 $("speakWord").hidden=!x||!speechSupported||x.t.direction==="ru-es"&&!active.flipped;
 $("speakExample").hidden=!x||!speechSupported||!active.flipped||!active.s.show_examples||!audio.examples||!x.c?.examples?.[0]?.text;
 $("stopSpeech").hidden=!speechSupported||!x;
 if(audio.auto&&!$("speakWord").hidden)playCard(false);
}
function audioRevealed(){
 const x=currentAudioCard();if(!x)return;
 $("speakWord").hidden=!speechSupported;
 $("speakExample").hidden=!speechSupported||!audio.examples||!active.s.show_examples||!x.c?.examples?.[0]?.text;
 if(audio.auto&&x.t.direction==="ru-es")playCard(false);
}
