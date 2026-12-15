(function(root){
    const node=(tag,text,classes)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(classes)e.className=classes;return e;};
    function render(host,bookings){
        host.replaceChildren();
        for(const b of bookings){
            const card=node('article',undefined,'card'),top=node('div',undefined,'summary-top'),heading=node('div');heading.append(node('h2',b.booking_no),node('span',b.mode+' · '+String(b.run_date||'').split('-').reverse().join('/'),'badge'));
            top.append(heading,node('strong','เสร็จ '+b.completed+' / '+b.total+' เที่ยว'));card.append(top,node('p',[b.origin,b.factory,b.destination].filter(Boolean).join(' → '),'route'));
            const stations=node('div',undefined,'station-grid');
            for(const [key,label]of [['pickup','PICK UP'],['delivery','DELIVERY'],['return','RETURN']]){
                const p=b.stations[key],box=node('div',undefined,'station'),bar=node('div',undefined,'bar'),fill=node('i');fill.style.width=(p.total?Math.min(100,p.done/p.total*100):0)+'%';bar.append(fill);box.append(node('small',label),node('strong',p.done+' / '+p.total),bar);stations.append(box);
            }
            card.append(stations);const details=node('details'),scroll=node('div',undefined,'scroll'),table=node('table'),head=node('thead'),tr=node('tr');
            for(const label of ['เที่ยว','เบอร์ตู้','ขั้นตอนการทำงาน'])tr.append(node('th',label));head.append(tr);table.append(head);const body=node('tbody');
            for(const order of b.orders){const row=node('tr');for(const value of [order.order_id,order.containers.filter(Boolean).join(' / ')||'ยังไม่ได้เบอร์ตู้',order.status])row.append(node('td',value));body.append(row);}
            table.append(body);scroll.append(table);details.append(node('summary','ดูรายละเอียด '+b.total+' เที่ยว'),scroll);card.append(details);host.append(card);
        }
        if(!bookings.length)host.append(node('p','ไม่มี Booking ค้างในรายการที่เลือก','muted'));
    }
    root.TmsLineMonitorView={render};
})(window);
