(() => {
    const Grid=window.TmsGrid;
    Grid.contentWidth=(grid,col)=>{
        const prop=String(grid._prop(col)),config=grid.columns[col]||{};
        if(prop==='_checkbox'||config.type==='checkbox'&&String(grid.getColHeader(grid.order.indexOf(col))).trim()==='')return 48;
        if(prop==='_action')return 98;
        if(prop.startsWith('_copy_'))return 150;
        if(prop.startsWith('_accept_'))return 136;
        if(prop==='_container2')return 160;
        if(prop==='additional_total')return 190;
        if(prop==='_stop_action')return 210;
        const header=String(grid.getColHeader(grid.order.indexOf(col))||'');
        if(Grid._measureContext===undefined){
            Grid._measureContext=typeof window.CanvasRenderingContext2D==='function'?document.createElement('canvas').getContext('2d'):null;
            if(Grid._measureContext)Grid._measureContext.font='500 12px Prompt, sans-serif';
        }
        const measure=text=>{
            if(Grid._measureContext)return Math.max(0,...String(text).split(/[\r\n]/).map(line=>Grid._measureContext.measureText(line).width));
            // Thai-aware fallback for DOM tests or browsers without Canvas.
            return Math.max(0,...String(text).split(/[\r\n]/).map(line=>[...line].reduce((width,ch)=>width+(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch)?0:/[\u0E00-\u0E7F]/.test(ch)?8:/[MW@]/.test(ch)?10:7),0)));
        };
        let width=measure(header)+46;
        for(const row of grid.source.slice(0,200)){
            let value=row[grid._prop(col)];if(value==null)continue;
            if(config.type==='numeric')value=Number(value).toLocaleString('th-TH',{minimumFractionDigits:2});
            width=Math.max(width,measure(value)+28);
        }
        const min=prop.includes('cutoff')?220:prop.includes('appointment')?180:prop==='order_id'||prop==='booking_no'?150:prop.endsWith('_driver')?180:config.type==='checkbox'?100:100;
        const max=/note|remark|summary|location|factory|origin|destination/.test(prop)?300:prop.endsWith('_driver')?250:240;
        const saved=Array.isArray(grid.options.colWidths)?grid.options.colWidths[col]:undefined;
        return Math.max(min,Math.min(max,Math.max(width,Number(saved)||0)));
    };
})();
