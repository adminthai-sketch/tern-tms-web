const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
async function fixture(path='admin.html'){
    const {Window}=await import('happy-dom');
    const window=new Window({url:'http://tms.local/'+path,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
    const html=fs.readFileSync('public/'+path,'utf8');
    window.document.write(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();
    await new Promise(resolve=>setTimeout(resolve,10));
    const rows={trucks:[[1,'A','OLD','ACTIVE','BRAND','MODEL'],[2,'B','TYPE B','ACTIVE','','']],roles:[[1,'Admin',true,true,true,true,true]],
        truck_assignments:[[1,'A','OLD','Driver']],driver_info:[],customers:[[1,'C1','Company A','A','Bill A','01','Address A','',30],[2,'C2','Company B','B','Bill B','02','Address B','',30]],rates:[],users:[]};
    const posts=[],alerts=[],actions=[];let failSave=false,failRead=false,nextId=10;
    window.confirm=()=>true;window.alert=message=>alerts.push(message);window.localStorage.setItem('tms_user','{"username":"admin"}');
    class Grid {
        constructor(host,settings){this.settings=settings;this.loadData(settings.data);}
        getSourceData(){return structuredClone(this.data);}
        getSourceDataAtRow(physical){return structuredClone(this.data[physical]);}
        toPhysicalRow(visual){return visual;}
        toVisualRow(physical){return physical;}
        propToCol(prop){return prop;}
        getActiveEditor(){return this.editor;}
        getSelected(){return [[0,1,0,1]];}
        getPlugin(){return {getHiddenColumns:()=>[],manualColumnWidths:[]};}
        loadData(rows){this.data=structuredClone(rows);}
        updateSettings(settings){Object.assign(this.settings,settings);}
        setSourceDataAtCell(writes,source){for(const [row,prop,value]of writes)this.data[row][prop]=value;this.settings.afterChange?.call(this,writes,source);}
        setDataAtRowProp(row,prop,value,source='edit'){
            const writes=Array.isArray(row)?row:[[row,prop,value]],changes=[];
            for(const [index,key,val]of writes){changes.push([index,key,this.data[index][key],val]);this.data[index][key]=val;}
            this.settings.afterChange?.call(this,changes,Array.isArray(row)?prop||'edit':source);
        }
        alter(action,row,amount=1){
            actions.push(action);
            // The pinned 12.1.2 grid supports insert_row, not the newer insert_row_above API.
            if(action==='insert_row')this.data.splice(row,0,new Array(this.settings.columns.length).fill(null));
            else if(action==='remove_row')this.data.splice(row,amount);else throw Error('Unsupported grid action: '+action);
        }
        countRows(){return this.data.length;}
        selectCell(){} render(){} destroy(){}
    }
    window.TmsGrid=Grid;
    window.fetch=async(url,options={})=>{
        const key=url.split('/').at(-1);
        if(options.method==='POST'){
            const body=JSON.parse(options.body);posts.push({key,body});
            if(failSave)return {ok:false,status:503,json:async()=>({success:false,message:'offline'})};
            rows[key]=rows[key].filter(row=>!body.deletedIds.includes(row[0]));
            for(const input of body.data){const index=rows[key].findIndex(row=>row[0]===input[0]);if(index<0)rows[key].push([++nextId,...input.slice(1)]);else rows[key][index]=input;}
            return {ok:true,json:async()=>({success:true,message:'saved'})};
        }
        return {ok:!failRead,json:async()=>({success:!failRead,data:structuredClone(rows[key]||[]),truckList:['A','B'],driverList:['Driver'],truckTypes:{A:'OLD',B:'TYPE B'}})};
    };
    window.eval(fs.readFileSync('public/js/admin-master-store.js','utf8'));
    const script=fs.readFileSync('public/js/admin-master.js','utf8');
    window.eval(script+'\nwindow.adminTest={get grid(){return hotMasterInstance},get store(){return masterStore},get reload(){return masterReloadRequired}};');
    const search=async query=>{const input=window.document.getElementById('global-search');input.value=query;input.dispatchEvent(new window.Event('input'));await new Promise(resolve=>setImmediate(resolve));};
    return {window,rows,posts,alerts,actions,search,set failSave(value){failSave=value;},set failRead(value){failRead=value;},close:()=>window.happyDOM.abort()};
}
test('Admin add-row and Popup work with the pinned grid API and save all new vehicle details',async()=>{
    const f=await fixture(),w=f.window,d=w.document;
    try{
        await w.switchMasterTab('trucks');await w.addNewRow();
        w.adminTest.grid.setDataAtRowProp([[0,1,'NEW'],[0,2,'TERN-10'],[0,3,'ACTIVE'],[0,4,'ISUZU'],[0,5,'MODEL X']]);
        await w.saveCurrentMaster();assert.equal(f.rows.trucks.find(row=>row[1]==='NEW')[5],'MODEL X');
        w.openAddModal();for(const [index,value]of [[1,'POPUP'],[2,'CUSTOM'],[3,'ACTIVE'],[4,'BRAND'],[5,'MODEL']])d.getElementById('add-input-'+index).value=value;
        w.submitAddForm();await w.saveCurrentMaster();assert.equal(f.rows.trucks.find(row=>row[1]==='POPUP')[2],'CUSTOM');
        assert.deepEqual(f.actions,['insert_row','insert_row']);assert.equal(w.adminTest.store.dirty,false);
    }finally{await f.close();}
});

test('staff master workspace keeps two data groups separate from accounts and edits the filtered customer by its stable ID',async()=>{
    const f=await fixture('master-data.html'),w=f.window,d=w.document;
    try{
        await w.switchMasterTab('customers');await f.search('Company B');await w.editMasterCustomer(0);
        assert.equal(d.getElementById('add-input-3').value,'B');d.getElementById('add-input-4').value='New Bill B';w.submitAddForm();await w.saveCurrentMaster();
        assert.equal(f.rows.customers.find(row=>row[0]===2)[4],'New Bill B');assert.equal(f.rows.customers.find(row=>row[0]===1)[4],'Bill A');
        assert.equal(f.posts.at(-1).body.data.length,1);assert.equal(f.posts.at(-1).body.data[0][0],2);
        const count=f.posts.length;await w.switchMasterTab('roles');await w.saveCurrentMaster();assert.equal(f.posts.length,count);
        await w.switchMasterTab('customers');w.openAddModal();d.getElementById('add-input-2').value='';d.getElementById('add-input-3').value='';w.submitAddForm();assert.equal(d.getElementById('add-modal').classList.contains('hidden'),false);
    }finally{await f.close();}
});
test('search/add keep edited hidden trucks, and filtered deletes save only the selected ID',async()=>{
    const f=await fixture(),w=f.window;
    try{
        await w.switchMasterTab('trucks');w.adminTest.grid.setDataAtRowProp(0,2,'CHANGED');
        await f.search('TYPE B');await w.addNewRow();assert.equal(w.adminTest.store.payload()[0][2],'CHANGED');
        await w.saveCurrentMaster();assert.equal(f.posts[0].body.data.length,1);assert.equal(f.rows.trucks[0][2],'CHANGED');
        await f.search('TYPE B');w.deleteSingleRow(0);await w.saveCurrentMaster();
        assert.deepEqual(f.posts.at(-1).body.deletedIds,[2]);assert.equal(f.rows.trucks.length,1);assert.equal(f.rows.trucks[0][0],1);
    }finally{await f.close();}
});
test('failed saves retain input; a successful save followed by a failed reload retries GET instead of inserting twice',async()=>{
    const f=await fixture(),w=f.window;
    try{
        await w.switchMasterTab('trucks');w.adminTest.grid.setDataAtRowProp(0,2,'RETRY');
        f.failSave=true;await w.saveCurrentMaster();assert.equal(w.adminTest.store.dirty,true);assert.match(f.alerts.at(-1),/offline/);
        f.failSave=false;f.failRead=true;await w.saveCurrentMaster();assert.equal(w.adminTest.reload,true);
        const count=f.posts.length;await w.saveCurrentMaster();assert.equal(f.posts.length,count);
        f.failRead=false;await w.saveCurrentMaster();assert.equal(w.adminTest.reload,false);assert.equal(w.adminTest.store.dirty,false);
    }finally{await f.close();}
});
test('role Popup saves real booleans, and assignment type follows a selected truck without changing its driver',async()=>{
    const f=await fixture(),w=f.window,d=w.document;
    try{
        await w.switchMasterTab('roles');w.openAddModal();d.getElementById('add-input-1').value='Operation';d.getElementById('add-input-2').checked=true;d.getElementById('add-input-7').checked=true;
        w.submitAddForm();await w.saveCurrentMaster();const role=f.posts.at(-1).body.data[0];assert.equal(role[2],true);assert.equal(role[3],false);assert.equal(role[7],true);
        w.eval(fs.readFileSync('public/js/admin-roles.js','utf8'));w.adminRenderRoleSummary([[1,'Admin',true,true,true,true,true,true],[2,'Operation',true,false,false,false,false,true]]);
        assert.equal(d.querySelectorAll('.admin-role-card').length,3);assert.equal(d.querySelector('.role-teal strong').textContent,'2');
        w.adminRenderRoleSummary(null);assert.equal(d.getElementById('admin-role-summary').hidden,true);
        await w.switchMasterTab('truck_assignments');w.adminTest.grid.setDataAtRowProp(0,1,'B');
        const row=w.adminTest.store.payload()[0];assert.equal(row[2],'TYPE B');assert.equal(row[3],'Driver');
    }finally{await f.close();}
});
