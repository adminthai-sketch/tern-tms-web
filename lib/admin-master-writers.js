const crypto=require('crypto');
const m=require('./admin-master');
module.exports=function registerAdminSaves(router,pool){
    function save(path,width,table,normalize,write,message,lock=718209){
        router.post(path,async(req,res)=>{
            let input;
            try{
                input=m.requestRows(req.body,width);
                input.rows=input.rows.map(row=>[row[0],...normalize(row)]);
            }catch(error){const result=m.errorResult(error);return res.status(result.status).json({success:false,message:result.message});}
            return m.transaction(pool,res,async client=>{
                await client.query('SELECT pg_advisory_xact_lock($1)',[lock]);
                const stamped=await m.timestampTables(client,[table]);
                // Validate references and duplicates before a requested deletion can take place.
                await write(client,input,stamped);
                return {saved_count:input.rows.length,deleted_count:input.deletedIds.length};
            },message);
        });
    }
    function fleet(path,table,nameField,width,normalize){
        save(path,width,table,normalize,async(client,input,stamped)=>{
            const fields=table==='trucks'?['plate_number','vehicle_type','status','brand','model']:['driver_name','nickname','phone_number','status'];
            const names=new Set(),prepared=[];
            for(const [id,...values]of input.rows){
                const key=values[0].toLowerCase();if(names.has(key))throw m.failure('ทะเบียนหรือชื่อซ้ำในรายการที่บันทึก',409);names.add(key);
                const matches=await client.query(`SELECT id FROM ${table} WHERE lower(trim(${nameField}))=lower($1) AND id<>COALESCE($2,0)`,[values[0],id]);
                if(matches.rows.length&&(id||matches.rows.length>1))throw m.failure('ทะเบียนหรือชื่อนี้มีอยู่แล้ว กรุณาแก้ไขจากรายการเดิม',409);
                prepared.push([id||matches.rows[0]?.id||null,values]);
            }
            await m.remove(client,table,input.deletedIds);
            for(const [id,values]of prepared){
                if(id)await m.update(client,table,id,fields,values,stamped);
                else await m.insert(client,table,fields,values);
            }
        },'บันทึกข้อมูล'+(table==='trucks'?'รถ':'คนขับ')+'เรียบร้อย',718210);
    }
    fleet('/trucks','trucks','plate_number',6,row=>[
        m.required(row[1],'ทะเบียนรถ',100),m.required(row[2],'ประเภทรถ',100),
        m.status(row[3],['ACTIVE','INACTIVE','MAINTENANCE']),m.text(row[4],'ยี่ห้อรถ',100),m.text(row[5],'รุ่นรถ',100)]);
    fleet('/driver_info','drivers','driver_name',5,row=>[
        m.required(row[1],'ชื่อคนขับ',255),m.text(row[2],'ชื่อเล่น',100),m.text(row[3],'เบอร์โทรศัพท์',50),m.status(row[4],['ACTIVE','INACTIVE','RESIGNED'])]);

    save('/truck_assignments',4,'truck_assignments',row=>[
        m.required(row[1],'ทะเบียนรถ',100),null,m.text(row[3],'ชื่อคนขับ',255)],async(client,input,stamped)=>{
        const pairs=[],seen=new Set();
        for(const [id,plate,,driver]of input.rows){
            if(seen.has(plate))throw m.failure('ทะเบียนรถซ้ำในรายการจับคู่',409);seen.add(plate);
            const truck=await client.query('SELECT id FROM trucks WHERE plate_number = $1',[plate]);
            if(truck.rows.length!==1)throw m.failure('ไม่พบทะเบียนรถที่เลือกในข้อมูลรถ หรือมีข้อมูลซ้ำ');
            let driverId=null;
            if(driver){const result=await client.query('SELECT id FROM drivers WHERE driver_name = $1',[driver]);
                if(result.rows.length!==1)throw m.failure('ไม่พบคนขับที่เลือกในข้อมูลพนักงานขับรถ หรือมีชื่อซ้ำ');driverId=result.rows[0].id;}
            let targetId=id;
            if(!id){const existing=await client.query('SELECT id FROM truck_assignments WHERE truck_id=$1',[truck.rows[0].id]);
                if(existing.rows.length>1)throw m.failure('รถคันนี้มีรายการจับคู่ซ้ำ กรุณาตรวจรายการเดิม',409);targetId=existing.rows[0]?.id||null;}
            pairs.push([targetId,truck.rows[0].id,driverId]);
        }
        await m.remove(client,'truck_assignments',input.deletedIds);
        for(const [id,truck,driver]of pairs){
            if(id)await m.update(client,'truck_assignments',id,['truck_id','driver_id'],[truck,driver],stamped);
            else await m.insert(client,'truck_assignments',['truck_id','driver_id'],[truck,driver]);
        }
    },'บันทึกการจับคู่รถ–คนขับเรียบร้อย',718211);

    save('/customers',9,'customers',row=>[m.text(row[1],'รหัสลูกค้า',100)||null,m.required(row[2],'ชื่อลูกค้า',255),
        m.required(row[3],'ตัวย่อลูกค้า',100),m.text(row[4],'ชื่อออกบิล',255),m.text(row[5],'เบอร์โทรศัพท์',50),
        m.text(row[6],'ที่อยู่',10000),m.text(row[7],'เลขผู้เสียภาษี',50),m.number(row[8],'เครดิต',30)],async(client,input,stamped)=>{
        await client.query('LOCK TABLE customers IN SHARE ROW EXCLUSIVE MODE');
        const seen=new Set();
        for(const [id,...values]of input.rows){
            const key=values[2].toLowerCase();if(seen.has(key))throw m.failure('ตัวย่อลูกค้าซ้ำในรายการ',409);seen.add(key);
            const duplicate=await client.query('SELECT id FROM customers WHERE lower(trim(short_name))=lower($1) AND id<>COALESCE($2,0)',[values[2],id]);
            if(duplicate.rows.length)throw m.failure('ตัวย่อลูกค้านี้มีอยู่แล้ว กรุณาแก้ไขจากรายการเดิม',409);
        }
        await m.remove(client,'customers',input.deletedIds);
        const fields=['customer_no','customer_name','short_name','billing_name','phone_number','address','tax_id','credit_term'];
        for(const [id,...values]of input.rows){
            if(id)await m.update(client,'customers',id,fields,values,stamped);
            else await m.insert(client,'customers',values[0]?fields:fields.slice(1),values[0]?values:values.slice(1));
        }
    },'บันทึกข้อมูลลูกค้าเรียบร้อย');

    save('/rates',16,'rates',row=>[m.required(row[1],'ลูกค้า',100),m.required(row[2],'ชื่องาน',255),
        ...[3,4,5].map(i=>m.text(row[i],'ข้อมูลเส้นทาง',1000)),m.number(row[6],'จำนวนตู้',1),m.text(row[7],'ประเภทงาน',100),
        ...Array.from({length:8},(_,i)=>m.number(row[i+8],'ราคา'))],async(client,input,stamped)=>{
        const records=[];
        for(const [id,shortName,...values]of input.rows){
            const customer=await client.query('SELECT id FROM customers WHERE short_name=$1',[shortName]);
            if(customer.rows.length!==1)throw m.failure('ไม่พบลูกค้าที่เลือกในเรทราคา หรือมีตัวย่อซ้ำ');
            records.push([id,customer.rows[0].id,...values]);
        }
        await m.remove(client,'rates',input.deletedIds);
        const fields=['customer_id','job_name','origin','destination','run_type','container_count','job_type',
            'trip_fee_6w','trip_fee_10w','trip_fee_12w','trip_fee_cash','trans_fee_6w','trans_fee_10w','trans_fee_12w','trans_fee_cash'];
        for(const [id,...values]of records){if(id)await m.update(client,'rates',id,fields,values,stamped);else await m.insert(client,'rates',fields,values);}
    },'บันทึกเรทราคาเรียบร้อย');

    save('/roles',10,'roles',row=>[m.required(row[1],'ชื่อกลุ่มสิทธิ์',100),...[2,3,4,5,6,7,8,9].map(i=>{
        if(m.blank(row[i]))return i>=7?null:false;if(typeof row[i]!=='boolean')throw m.failure('สิทธิ์ต้องเป็นช่องติ๊กเลือก');return row[i];})],async(client,input,stamped)=>{
        await m.remove(client,'roles',input.deletedIds);
        for(const [id,name,...flags]of input.rows){
            const previous=id?await client.query('SELECT permissions FROM roles WHERE id=$1',[id]):{rows:[]};
            const permissions={...(previous.rows[0]?.permissions||{}),...Object.fromEntries(['monitor','booking','dispatch','billing','admin'].map((key,i)=>[key,flags[i]]))};
            if(flags[5]!==null)permissions.dashboard=flags[5];else if(!id)permissions.dashboard=false;
            for(const [key,index]of [['master_data',6],['line_customers',7]])if(flags[index]!==null)permissions[key]=flags[index];else if(!id)permissions[key]=false;
            if(id)await m.update(client,'roles',id,['role_name','permissions'],[name,permissions],stamped);
            else await m.insert(client,'roles',['role_name','permissions'],[name,permissions]);
        }
    },'บันทึกกลุ่มสิทธิ์เรียบร้อย');

    save('/users',6,'users',row=>[m.required(row[1],'ชื่อผู้ใช้งาน',100),m.text(row[2],'ชื่อ-นามสกุล',255),
        m.text(row[3],'อีเมล',255),m.text(row[4],'กลุ่มสิทธิ์',100),m.status(row[5],['ACTIVE','INACTIVE'])],async(client,input,stamped)=>{
        const prepared=[],seen=new Set();
        for(const [id,username,name,email,role,status]of input.rows){
            if(seen.has(username))throw m.failure('ชื่อผู้ใช้งานซ้ำในรายการ',409);seen.add(username);
            let roleId=null;if(role){const result=await client.query('SELECT id FROM roles WHERE LOWER(role_name) = LOWER($1)',[role]);
                if(result.rows.length!==1)throw m.failure('ไม่พบกลุ่มสิทธิ์ที่เลือก');roleId=result.rows[0].id;}
            prepared.push([id,username,name,email,roleId,status]);
        }
        await m.remove(client,'users',input.deletedIds);
        for(const [id,...values]of prepared){
            const fields=['username','full_name','email','role_id','status'];
            if(id)await m.update(client,'users',id,fields,values,stamped);
            else await m.insert(client,'users',[...fields,'password_hash'],[...values,crypto.createHash('sha256').update('password123').digest('hex')]);
        }
    },'บันทึกข้อมูลผู้ใช้งานเรียบร้อย');
};
