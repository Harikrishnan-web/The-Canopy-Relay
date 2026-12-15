// The report period belongs to this browser. Authentication never changes
// the signed-in administrator or writes to the farm's Firestore documents.
export function setupReportAccess({getFarm,verify,refresh}){
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','reportAccessTitle');
  dialog.innerHTML=`<form method="dialog">
    <h2 id="reportAccessTitle"></h2>
    <p data-explanation></p>
    <label>Report password<input type="password" autocomplete="off" required autofocus></label>
    <p role="alert"></p>
    <div class="capture-actions">
      <button type="button">Cancel</button>
      <button class="primary" type="submit"></button>
    </div>
  </form>`;
  document.body.append(dialog);
  const find=selector=>dialog.querySelector(selector);
  const password=find('input'),submit=find('[type=submit]'),error=find('[role=alert]');
  let request=null;
  function close(){
    request=null;
    password.value='';
    if(dialog.open)dialog.close();
  }
  find('[type=button]').onclick=close;
  dialog.oncancel=close;
  function open(restore){
    const farm=getFarm();
    if(!farm || dialog.open)return;
    request={id:farm.id,restore};
    error.textContent=password.value='';
    submit.disabled=password.disabled=false;
    find('h2').textContent=submit.textContent=restore?'Restore full report':'Reset report';
    find('[data-explanation]').textContent=farm.name+' · '+(restore?
      'Remove the report start time and date filters in this browser.':
      'Start a new period in this browser. Only readings saved after the reset will be included.')+
      ' Farm readings will stay unchanged.';
    dialog.showModal();
  }
  find('form').onsubmit=async event=>{
    event.preventDefault();
    const action=request;
    if(!action || submit.disabled || !password.value)return;
    submit.disabled=password.disabled=true;
    error.textContent='Checking password…';
    const secret=password.value;
    password.value='';
    try{
      await verify(secret);
      if(request!==action || !dialog.open || getFarm()?.id!==action.id)return;
      const key='canopy:period:'+action.id;
      try{
        if(action.restore){
          localStorage.removeItem(key);
          document.getElementById('fromDate').value=document.getElementById('toDate').value='';
        }else localStorage.setItem(key,String(Date.now()));
      }catch{
        error.textContent='Allow browser storage to change the report period.';
        return;
      }
      close();
      refresh();
    }catch(e){
      if(request!==action)return;
      error.textContent=['auth/invalid-credential','auth/wrong-password'].includes(e.code)?
        'Incorrect report password. Try again.':e.code==='auth/too-many-requests'?
        'Too many attempts. Try again later.':'Could not verify the password. Check your connection and try again.';
    }finally{
      if(request===action){
        submit.disabled=password.disabled=false;
        password.focus();
      }
    }
  };
  return {open,close};
}
