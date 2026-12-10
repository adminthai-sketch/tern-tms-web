const {defaultSettings,validateSettings}=require('../public/js/report-rules');
function reportMonth(value){
    if(typeof value!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(value))throw Object.assign(Error('กรุณาเลือกเดือนให้ถูกต้อง'),{status:400});
    return value;
}
async function loadReportSettings(db,month){
    try{
        const result=await db.query('SELECT settings,revision FROM analytics_report_settings WHERE report_month=$1::date',[month+'-01']);
        return {settings:result.rows[0]?.settings||defaultSettings(),revision:result.rows[0]?.revision||0,settings_available:true};
    }catch(error){
        if(error.code==='42P01')return {settings:defaultSettings(),revision:0,settings_available:false};
        throw error;
    }
}
async function saveReportSettings(pool,month,settings,revision,actor){
    let client;
    try{
        if(!Number.isSafeInteger(revision)||revision<0)throw Object.assign(Error('เวอร์ชันการตั้งค่าไม่ถูกต้อง'),{status:400});
        settings=validateSettings(settings,month);
        client=await pool.connect();await client.query('BEGIN');
        const saved=await client.query(`INSERT INTO analytics_report_settings(report_month,settings,updated_by)
            SELECT $1::date,$2::jsonb,$3 WHERE $4=0
            ON CONFLICT(report_month) DO NOTHING RETURNING revision`,[month+'-01',JSON.stringify(settings),actor,revision]);
        let row=saved.rows[0];
        if(!row&&revision>0){
            const updated=await client.query(`UPDATE analytics_report_settings SET settings=$2::jsonb,updated_by=$3,
                updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE report_month=$1::date AND revision=$4 RETURNING revision`,
                [month+'-01',JSON.stringify(settings),actor,revision]);
            row=updated.rows[0];
        }
        if(!row)throw Object.assign(Error('การตั้งค่าถูกแก้ไขแล้ว กรุณาโหลดใหม่ก่อนบันทึก'),{status:409});
        await client.query(`INSERT INTO analytics_report_settings_history(report_month,revision,settings,changed_by)
            VALUES($1::date,$2,$3::jsonb,$4)`,[month+'-01',row.revision,JSON.stringify(settings),actor]);
        await client.query('COMMIT');return {settings,revision:row.revision,settings_available:true};
    }catch(error){if(client)await client.query('ROLLBACK');throw error;}
    finally{if(client)client.release();}
}
module.exports={reportMonth,loadReportSettings,saveReportSettings};
