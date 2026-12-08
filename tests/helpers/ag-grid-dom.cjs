const fs=require('node:fs');
async function createWindow(){
    const {Window}=await import('happy-dom');
    const window=new Window({url:'http://tms.local',settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    const errors=[];window.alert=message=>errors.push(String(message));
    window.Option=function(text='',value='',defaultSelected=false,selected=false){const option=window.document.createElement('option');option.text=text;option.value=value;option.defaultSelected=defaultSelected;option.selected=selected;return option;};
    const innerText=Object.getOwnPropertyDescriptor(window.HTMLElement.prototype,'innerText');
    Object.defineProperty(window.HTMLElement.prototype,'innerText',{get:innerText.get,set(value){innerText.set.call(this,String(value));}});
    window.addEventListener('error',event=>{errors.push(event.error?.stack||event.message);event.preventDefault();});
    Object.defineProperty(window.HTMLElement.prototype,'clientWidth',{get(){return this.classList.contains('tms-grid')?1000:135;}});
    Object.defineProperty(window.HTMLElement.prototype,'offsetWidth',{get(){return this.clientWidth;}});
    Object.defineProperty(window.HTMLElement.prototype,'clientHeight',{get(){return this.classList.contains('tms-grid')||this.classList.contains('ag-body-viewport')?400:35;}});
    Object.defineProperty(window.HTMLElement.prototype,'offsetHeight',{get(){return this.clientHeight;}});
    window.eval(fs.readFileSync('public/vendor/ag-grid-community-36.3.0/ag-grid-community.min.js','utf8'));
    for(const module of ['tms-grid','tms-grid-sizing','tms-grid-columns','tms-grid-plugins','tms-grid-clipboard'])window.eval(fs.readFileSync('public/js/grid/'+module+'.js','utf8'));
    return {window,errors,close:()=>window.happyDOM.abort()};
}
async function createGrid(settings){
    const environment=await createWindow(),{window}=environment;
    const root=window.document.createElement('div');root.id='test-grid';window.document.body.append(root);
    const grid=new window.TmsGrid(root,settings);await grid.ready;
    return {...environment,grid,root};
}
module.exports={createWindow,createGrid};
