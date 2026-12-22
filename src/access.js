import {account, isHosted, preferences} from './account.js';

const idleKey='lokal-protected-minutes';
const choices=[5,15,30,60,0];
export function lockMinutes(){
  const value=Number(preferences.getItem(idleKey)??15);
  return choices.includes(value)?value:15;
}
export function lockPanel(){
  const selected=lockMinutes();
  return `<section class="panel install-panel lock-preferences">
    <div><span class="mini-label">This device</span><h2>Automatic lock</h2>
      <p class="subtle" id="lock-description">Hide Documents and password-protected shared spaces after inactivity. Leaving a protected area always locks it.</p>
    </div>
    <label>Lock after<select id="lock-minutes" aria-describedby="lock-description">
      ${choices.map(n=>'<option value="'+n+'"'+(n===selected?' selected':'')+'>'+(n?n+' minutes':'Off')+'</option>').join('')}
    </select></label>
  </section>`;
}
let minutes=15;
let base='',opening,checking;
let generation=0;
let onProtectedOpen;
function baseSession(){
  if(base)return Promise.resolve(base);
  if(!opening) opening=authRequest({action:'open'},'').then(async res=>{
    if(!res.ok)throw Error('Reopen the updated Lokal app to connect.');
    const data=await res.json();
    if(!data.token)throw Error('Session unavailable.');
    return base=data.token;
  }).finally(()=>{opening=null;});
  return opening;
}
const endpoint = isHosted ? '/community/access' : '/api/access';
const verifierKey = 'lokal-screen-verifier';
const text = new TextEncoder();
const titles = {archive:'Documents', combined:'protected content'};
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

let session = '';
let credentials;
let prompt;
let timer;
let lastInput;
let lastTick;
let lastTouch;
let touchTimer;
let section = '';
let started = false;

async function derive(password, salt) {
  const material = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bytes = Uint8Array.from(salt.match(/../g), pair => parseInt(pair,16));
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2', hash:'SHA-256', salt:bytes, iterations:600000
  }, material, 256);
  const proof = hex(new Uint8Array(bits));
  const offline = await crypto.subtle.digest('SHA-256', text.encode('lokal-offline:' + proof));
  return {proof, verifier:hex(new Uint8Array(offline))};
}

function authRequest(body, token = session) {
  const headers = isHosted ? {'X-Lokal-Actor':account.id} : {'X-Lokal-Client':'desktop'};
  if (token) headers['X-Lokal-Access'] = token;
  if (body) headers['Content-Type'] = 'application/json';
  return fetch(endpoint, {
    method:body ? 'POST' : 'GET', headers, body:JSON.stringify(body),
    cache:'no-store', redirect:'error', keepalive:body?.action==='end'
  });
}

async function readCredentials() {
  let response;
  try {
    response = await authRequest();
  } catch {
    const cached = JSON.parse(preferences.getItem(verifierKey) || 'null');
    if (cached?.salt && cached.verifier && (!isHosted || account.offline || !navigator.onLine)) {
      return {...cached, offline:true};
    }
    throw Error('Connect to your Lokal service and retry.');
  }
  if (!response.ok) throw Error('Reopen the updated Lokal app and try again.');
  const result = await response.json();
  if (result.salt === null) return {salt:hex(crypto.getRandomValues(new Uint8Array(16))), create:true};
  if (!/^[a-f0-9]{32}$/.test(result.salt)) throw Error('Unable to verify password settings.');
  return {salt:result.salt};
}

async function authenticate(password, scope) {
  const {salt, create, offline} = credentials;
  minutes=lockMinutes();
  const {proof, verifier} = await derive(password, salt);
  if (offline && !scope.startsWith('space:') && (!isHosted || !navigator.onLine)) {
    if (credentials.verifier !== verifier) throw Error('Incorrect password.');
    return;
  }
  let response;
  try {
    response = await authRequest({action:create?'create':'unlock', salt, proof, scope, minutes});
  } catch {
    const cached = JSON.parse(preferences.getItem(verifierKey) || 'null');
    if (!scope.startsWith('space:') && !create && cached?.salt === salt && (!isHosted || account.offline || !navigator.onLine)) {
      if (cached.verifier !== verifier) throw Error('Incorrect password.');
      session = '';
      return;
    }
    throw Error('Check your connection and try again.');
  }
  if (response.status === 403) throw Error('Incorrect password.');
  if (response.status === 409) throw Error('Password already set in another window. Reopen Lokal.');
  if (!response.ok) throw Error('Could not verify access. Try again.');
  const result = await response.json();
  if (!result.token) throw Error('Could not verify access.');
  session = result.token;
  credentials = {salt};
  try {
    preferences.setItem(verifierKey, JSON.stringify({salt, verifier}));
  } catch {
    // The authenticated online session can still be used with storage full.
    console.warn('Offline unlock is unavailable on this device.');
  }
}

function pauseMedia() {
  for (const media of document.querySelectorAll('audio,video')) media.pause();
}

function askPassword(scope, required) {
  if (prompt) return prompt.promise;
  let finish;
  const promise = new Promise(resolve => {finish = resolve;});
  const modal = document.createElement('dialog');
  modal.id = 'lokal-lock';
  modal.setAttribute('aria-labelledby','lock-title');
  modal.setAttribute('aria-describedby','lock-info');
  const create = credentials.create;
  const name=titles[scope]||'this shared space';
  const title = create ? 'Create your Lokal password' : 'Unlock ' + name;
  const info = create
    ? (isHosted?'Use your personal password for Documents and locked shared spaces. Keep it private.':'Choose a password for Documents and backups on this computer.')
    : (required?'Hidden after inactivity. ':'')+(scope.startsWith('space:')?'Enter your own online Lokal password.':'Enter your Lokal password to access '+name+'.');
  modal.innerHTML = `<form id="access-form">
    <div class="lock-wordmark"><span class="brand-mark">L</span>Lokal</div>
    <h1 id="lock-title">${title}</h1>
    <p id="lock-info">${info}</p>
    <label>Password
      <input type="password" name="password" required autofocus autocomplete="${create?'new-password':'current-password'}" maxlength="256" autocapitalize="off" spellcheck="false">
    </label>
    ${create?'<label>Confirm password<input type="password" name="confirm" required autocomplete="new-password" maxlength="256"></label><p class="lock-hint">Use at least 10 characters. Keep your password in a safe place.</p>':''}
    <p id="lock-error" role="alert"></p>
    <button class="btn primary" type="submit">${create?'Set password':'Unlock'}</button>
    <button class="btn quiet" type="button" id="lock-cancel">${required?'Leave protected area':'Cancel'}</button>
  </form>`;

  const form = modal.querySelector('form');
  const cancel = modal.querySelector('#lock-cancel');
  const field = form.elements.password;
  const error = modal.querySelector('#lock-error');
  const submit = form.querySelector('[type=submit]');
  const previous = document.activeElement;
  prompt = {promise, required, cancel, scope};
  document.body.append(modal);
  document.documentElement.classList.add('lokal-locked');
  pauseMedia();
  modal.showModal();
  field.focus({preventScroll:true});

  function close(success) {
    form.reset();
    prompt = null;
    document.documentElement.classList.remove('lokal-locked');
    modal.close();
    modal.remove();
    if (previous?.isConnected) previous.focus({preventScroll:true});
    finish(success);
  }
  const dismiss = () => {
    if (submit.disabled) return;
    if (required) {
      leaveSection();
      window.dispatchEvent(new Event('lokal:leave-locked'));
    }
    close(false);
  };
  modal.addEventListener('cancel', event => {event.preventDefault(); dismiss();});
  cancel.addEventListener('click', dismiss);
  // Keep the lock form separate from the workspace's draft and save handlers.
  for (const type of ['keydown','keyup','input','change','click','pointerdown']) {
    modal.addEventListener(type, event => event.stopPropagation());
  }
  form.addEventListener('submit',async event => {
    event.preventDefault();
    event.stopPropagation();
    if (submit.disabled) return;
    const password = field.value;
    if (create && password.trim().length < 10) {
      error.textContent = 'Use at least 10 characters.';
      return;
    }
    if (create && password !== form.elements.confirm.value) {
      error.textContent = 'Passwords do not match.';
      return;
    }
    error.textContent = '';
    submit.disabled = true;
    try {
      await authenticate(password, scope);
      clearTimeout(touchTimer);
      lastTouch = Date.now();
      section=scope;
      generation++;
      markActive();
      close(true);
    } catch (problem) {
      error.textContent = problem.message;
      form.reset();
      field.focus();
      setTimeout(() => {submit.disabled = false;}, 600);
    }
  });
  return promise;
}

function markActive() {
  lastInput=Date.now();
  lastTick=performance.now();
  clearTimeout(timer);
  if(minutes)timer=setTimeout(checkIdle,minutes*60000);
}

function lockSection() {
  if (prompt) return prompt.promise;
  if (!section) return false;
  clearTimeout(timer);
  clearTimeout(touchTimer);
  generation++;
  if (session) authRequest({action:'end'}).catch(()=>{});
  session='';
  return askPassword(section,true);
}

function checkIdle() {
  if (!section || !minutes || prompt || !lastInput) return;
  const elapsed=Math.max(Date.now()-lastInput,performance.now()-lastTick);
  if(elapsed>=minutes*60000) {lockSection();return;}
  clearTimeout(timer);
  timer=setTimeout(checkIdle,minutes*60000-elapsed);
}

function touchSession() {
  clearTimeout(touchTimer);
  checkIdle();
  if (!session || prompt) return;
  const current=session;
  lastTouch=Date.now();
  authRequest({action:'touch'}).then(response=>{
    if(response.status===401 && current===session && !prompt)lockSection();
  }).catch(()=>{});
}

function activity(event) {
  if (!event.isTrusted) return;
  if(prompt && !event.target.closest?.('#lokal-lock')) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if(!section || prompt)return;
  if(event.type==='pointermove' && !event.movementX && !event.movementY)return;
  checkIdle();
  if (prompt) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  markActive();
  if(!session)return;
  clearTimeout(touchTimer);
  if(lastInput-lastTouch>=60000)touchSession();
  else touchTimer=setTimeout(touchSession,1000);
}

export async function startAccess(afterUnlock) {
  if(started)return;
  started=true;
  onProtectedOpen=afterUnlock;
  for(const event of ['pointerdown','pointermove','touchstart','touchmove','keydown','wheel','input','click']) {
    window.addEventListener(event,activity,{capture:true,passive:false});
  }
  window.addEventListener('pagehide',event=>{
    if(event.persisted && section)lockSection();
    else leaveSection();
    if(base)authRequest({action:'end'},base).catch(()=>{});
    base='';
  });
  window.addEventListener('pageshow',checkIdle);
  window.addEventListener('focus',checkIdle);
  document.addEventListener('visibilitychange',checkIdle);
  document.addEventListener('change',event=>{
    if (event.target.id!=='lock-minutes')return;
    const value=Number(event.target.value);
    if(!choices.includes(value))return;
    preferences.setItem(idleKey,String(value));
    if(section)lockSection();
  });
}

export function currentSection(){return section;}
export function screenLocked(){return !!prompt;}
// Drop late results after a lock, a new grant, or navigation to a different view.
export function viewGuard(){
  const view=location.hash,issued=generation;
  return ()=>view===location.hash && issued===generation && !prompt;
}
export function leaveSection(){
  if(!section && !session)return;
  generation++;
  clearTimeout(timer);
  clearTimeout(touchTimer);
  if(session)authRequest({action:'end'}).catch(()=>{});
  section=session='';
  lastInput=null;
}

export async function enterSection(next) {
  if (prompt) {
    const pending=prompt;
    if(!await pending.promise)return false;
    if(pending.scope===next)return section===next;
  }
  if(section===next)return true;
  if(checking) {
    const ok=await checking;
    if(section===next)return ok;
    return false;
  }
  leaveSection();
  const route=location.hash;
  checking=(async()=>{
    credentials=await readCredentials();
    if(route!==location.hash)return false;
    if(!await askPassword(next,false))return false;
    if(route!==location.hash){leaveSection();return false;}
    if(!next.startsWith('space:')){
      try {await onProtectedOpen?.();}
      catch(error){leaveSection();throw error;}
    }
    if(route!==location.hash||prompt){leaveSection();return false;}
    return section===next;
  })();
  try{return await checking;}finally{checking=null;}
}

export async function confirmAccess(scope='combined') {
  return enterSection(scope);
}

// Ordinary Windows operations may reconnect silently. Only the exact
// protected view can supply a password grant for a document or shared file.
export async function localFetch(url, options={}) {
  if (typeof location==='undefined'||!started)return fetch(url,options);
  const target=new URL(url,location.href);
  if(target.origin!==location.origin||!/^\/(api\/|local-context\/|community(?:\/|$))/.test(target.pathname))throw Error('Invalid Lokal address.');
  const scoped=target.pathname.startsWith('/community/') ||
    (/^\/api\/local-backup\/snapshots\/[^/]+$/.test(target.pathname)&&(!options.method||options.method==='GET')&&!target.search);
  const interrupted=()=>Error('The protected area was closed. Reopen it to try again.');
  async function send(retry) {
    const view=scoped?section:'';
    if(view && prompt && !await prompt.promise)throw interrupted();
    const id=generation;
    const grant=view?session:'';
    const token=grant||await baseSession();
    if(scoped&&id!==generation)throw interrupted();
    const result=await fetch(url,{...options,redirect:'error',
      headers:{...options.headers,'X-Lokal-Access':token,'X-Lokal-View':view}});
    if(scoped&&id!==generation)throw interrupted();
    if(retry && result.status===401 && result.headers.get('X-Lokal-Locked')==='1'){
      if(grant){
        if(!await lockSection()||view!==section)throw interrupted();
      }else if(token===base)base='';
      return send(false);
    }
    return result;
  }
  return send(true);
}
