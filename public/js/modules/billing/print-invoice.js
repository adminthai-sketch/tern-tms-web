let printData = [];
        let currentCustomerId = null;
        let cachedPrintLayout={};

        window.addEventListener('DOMContentLoaded', async () => {
            const urlParams = new URLSearchParams(window.location.search);
            const bookingNo = urlParams.get('booking') || urlParams.get('booking_no');
            const ivNo = urlParams.get('iv') || urlParams.get('iv_no');
            const orders = urlParams.get('orders');
            
            if(!bookingNo && !ivNo && !orders) {
                alert("ข้อมูลไม่ครบถ้วน ไม่พบเลข Booking หรือ เลข IV"); 
                return; 
            }

            try {
                // 🌟 โหลดข้อมูลจาก API
                const query = new URLSearchParams({iv:ivNo || '',booking:bookingNo || ''});
                if (orders) query.set('orders', orders);
                const res = await fetch('/api/billing/print-data?' + query);
                const result = await res.json();
                
                if(result.success && result.data && result.data.length > 0) {
                    printData = result.data;
                    const firstRow = printData[0];
                    currentCustomerId = firstRow.customer_id; // เก็บไว้บันทึก Layout ให้ถูกคน

                    // 🌟 ถ้าลูกค้ารายนี้เคยตั้งค่าเปิด/ปิดคอลัมน์ไว้ ให้โหลดมาใช้
                    if (firstRow.invoice_layout) {
                        try {
                            const layoutObj = typeof firstRow.invoice_layout === 'string' ? JSON.parse(firstRow.invoice_layout) : firstRow.invoice_layout;
                            applyCustomerLayout(layoutObj);
                        } catch(e) {}
                    }
                    
                    document.getElementById('btn-save-layout').classList.remove('hidden');

                    document.getElementById('doc-customer-name').innerText = firstRow.customer_name || '-';
                    document.getElementById('doc-customer-address').innerText = firstRow.address || '-';
                    document.getElementById('doc-customer-tax').innerText = firstRow.tax_id || '-';
                    document.getElementById('doc-booking-no').innerText = firstRow.booking_no || '-';

                    const dateVal = firstRow.billing_date || firstRow.run_date;
                    if(dateVal) {
                        const d = new Date(dateVal);
                        document.getElementById('doc-run-date').innerText = `${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getFullYear()}`;
                    } else {
                        document.getElementById('doc-run-date').innerText = '-';
                    }

                    document.getElementById('doc-iv-no').innerText = firstRow.iv_no || 'ยังไม่ออกเลข IV';
                    
                    const validAr = printData.find(r => r.ar_no && r.ar_no.trim() !== '' && r.ar_no.toLowerCase() !== 'null');
                    document.getElementById('sum-ar-no').innerText = validAr ? validAr.ar_no : '-';
                    document.getElementById('sum-price-type').innerText = firstRow.price_type || 'รถร่วม เงินสด';

                    const monthTh = dateVal ? new Date(dateVal).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }) : '';
                    document.getElementById('sum-desc').innerText = `ค่าขนส่ง ตู้เปิด+ตู้บรรจุ ${firstRow.destination || ''} ${monthTh}`;

                    renderPrintTable();
                } else {
                    document.getElementById('detail-tbody').innerHTML = `<tr><td colspan="20" class="text-center py-8 text-red-500 font-bold text-lg"><i class="fa-solid fa-triangle-exclamation mr-2"></i> ไม่พบข้อมูลสำหรับพิมพ์เอกสารนี้</td></tr>`;
                    alert("ไม่พบข้อมูลสำหรับการพิมพ์ (ระบบหาเลขที่บิลนี้ไม่เจอในฐานข้อมูล)");
                }
            } catch(e) {
                console.error(e);
                alert("เกิดข้อผิดพลาดในการดึงข้อมูลพิมพ์");
            }
        });

        function toggleColumn(className,checkboxId){invoicePrintColumns.toggleLegacy(checkboxId);}
        function applyCustomerLayout(layout){cachedPrintLayout=layout||{};invoicePrintColumns.load(cachedPrintLayout);}

        async function saveLayoutToCustomer() {
            if(!currentCustomerId) return;
            
            const layout = {
                ...cachedPrintLayout,
                print_columns_v1:invoicePrintColumns.snapshot(),
                'chk-jobname': document.getElementById('chk-jobname').checked,
                'chk-origin': document.getElementById('chk-origin').checked,
                'chk-dest': document.getElementById('chk-dest').checked,
                'chk-cartype': document.getElementById('chk-cartype').checked,
                'chk-driver': document.getElementById('chk-driver').checked,
                'chk-weight': document.getElementById('chk-weight').checked,
                'chk-trip': document.getElementById('chk-trip').checked,
                'chk-port': document.getElementById('chk-port').checked,
                'chk-deposit': document.getElementById('chk-deposit').checked,
                'chk-lift': document.getElementById('chk-lift').checked,
                'chk-shore': document.getElementById('chk-shore').checked,
                'chk-tax': document.getElementById('chk-tax').checked
            };

            const btn = document.getElementById('btn-save-layout');
            btn.disabled=true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> กำลังบันทึก...';

            try {
                const res = await fetch('/api/billing/save-layout', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ customer_id: currentCustomerId, layout: layout })
                });
                const data = await res.json();
                if(!res.ok||!data.success)throw Error(data.message||'บันทึกรูปแบบเอกสารไม่สำเร็จ');
                cachedPrintLayout=layout;
                if(data.success) {
                    btn.innerHTML = '<i class="fa-solid fa-check mr-1"></i> บันทึกฟอร์มนี้สำเร็จ!';
                    btn.classList.replace('bg-emerald-600', 'bg-blue-600');
                    setTimeout(() => {
                        btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i> บันทึกฟอร์มให้ลูกค้ารายนี้';
                        btn.classList.replace('bg-blue-600', 'bg-emerald-600');
                    }, 2500);
                }
            } catch(e) {
                alert(e.message||'บันทึกรูปแบบไม่สำเร็จ');
                btn.innerHTML='บันทึกฟอร์มให้ลูกค้ารายนี้';
            }finally{btn.disabled=false;}
        }

        function renderPrintTable() {
            const fmtMoney = (v) => Number(v) > 0 ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-';
            const revenueList = document.getElementById('print-extra-revenue-items');
            revenueList.replaceChildren();
            let revenueCents = 0;
            for (const row of printData) {
                if (!Array.isArray(row.additional_revenue)) continue;
                for (const item of row.additional_revenue) {
                    const amount = Number(item?.amount);
                    if (!item?.type || !Number.isFinite(amount) || amount <= 0) continue;
                    const entry = document.createElement('li');
                    entry.textContent = [row.order_id, item.type, item.note, fmtMoney(amount) + ' บาท'].filter(Boolean).join(' · ');
                    revenueList.append(entry);
                    revenueCents += Math.round(amount * 100);
                }
            }
            document.getElementById('print-extra-revenue').hidden = !revenueList.children.length;
            document.getElementById('print-extra-revenue-total').textContent = 'รวมรายได้อื่น ๆ ' + fmtMoney(revenueCents / 100) + ' บาท';
            const tbody = document.getElementById('detail-tbody');
            const tfoot = document.getElementById('detail-tfoot');
            tbody.innerHTML = '';

            let sumWeight = 0, sumTrip = 0, sumPort = 0, sumDeposit = 0, sumLift = 0, sumShore = 0;
            let sumVatPort = 0, sumVatLift = 0, sumVatShore = 0;
            const calcVat = (amt) => (Number(amt) > 0) ? (Number(amt) * 7 / 107) : 0;

            printData.forEach((row, idx) => {
                const weight = Number(row.gross_weight) || 0;
                const trip = Number(row.trip_fee) || 0;
                const port = Number(row.port_pass_fee) || 0;
                const deposit = Number(row.deposit_fee) || 0;
                const lift = Number(row.lift_fee) || 0;
                const shore = Number(row.shore_fee) || 0;

                const vatPort = calcVat(port);
                const vatLift = calcVat(lift);
                const vatShore = calcVat(shore);

                sumWeight += weight; sumTrip += trip; sumPort += port; sumDeposit += deposit; sumLift += lift; sumShore += shore;
                sumVatPort += vatPort; sumVatLift += vatLift; sumVatShore += vatShore;

                let dateStr = '-';
                if(row.run_date) {
                    const d = new Date(row.run_date);
                    dateStr = `${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getFullYear()}`;
                }

                tbody.innerHTML += `
                    <tr class="text-center hover:bg-slate-50 transition-colors">
                        <td>${idx + 1}</td>
                        <td class="text-[10.5px]">${dateStr}</td>
                        
                        <td class="col-jobname text-left px-1 truncate max-w-[60px]" title="${row.job_name || ''}">${row.job_name || ''}</td>
                        <td class="col-cartype text-blue-700 font-bold">${row.price_type || row.mode || '-'}</td>
                        <td class="font-bold text-slate-800">${row.plate || '-'}</td>
                        <td class="col-driver text-left px-1 truncate max-w-[60px]" title="${row.leg1_driver || ''}">${row.leg1_driver || '-'}</td>
                        <td class="font-bold text-left px-1.5 text-blue-900">${row.container_1_no || row.container_2_no || '-'}</td>
                        <td>${row.container_size || ''}</td>
                        
                        <td class="col-origin text-left px-1 truncate max-w-[60px]" title="${row.origin || ''}">${row.origin || ''}</td>
                        <td class="col-dest text-left px-1 truncate max-w-[60px]" title="${row.destination || ''}">${row.destination || ''}</td>
                        
                        <td class="col-weight text-right px-1.5">${fmtMoney(weight)}</td>
                        <td class="col-trip text-right px-1.5 font-bold text-blue-800 bg-blue-50/50">${fmtMoney(trip)}</td>
                        
                        <td class="col-port text-right px-1.5">${fmtMoney(port)}</td>
                        <td class="col-deposit text-right px-1.5">${fmtMoney(deposit)}</td>
                        <td class="col-lift text-right px-1.5">${fmtMoney(lift)}</td>
                        <td class="col-shore text-right px-1.5">${fmtMoney(shore)}</td>
                        
                        <td class="col-tax text-right px-1.5 text-slate-500">${vatPort > 0 ? fmtMoney(vatPort) : '-'}</td>
                        <td class="col-tax text-right px-1.5 text-slate-500">${vatLift > 0 ? fmtMoney(vatLift) : '-'}</td>
                        <td class="col-tax text-right px-1.5 text-slate-500">${vatShore > 0 ? fmtMoney(vatShore) : '-'}</td>
                        
                        <td class="text-left px-1 text-[9px] leading-tight">${row.billing_remark || '-'}</td>
                    </tr>
                `;
            });

            const totalQty = printData.length;
            const unitPrice = totalQty > 0 ? (sumTrip / totalQty) : 0;
            const totalArAmt = sumPort + sumDeposit + sumLift + sumShore;
            const totalVatAll = sumVatPort + sumVatLift + sumVatShore;

            document.getElementById('sum-qty').innerText = totalQty;
            document.getElementById('sum-unit-price').innerText = unitPrice.toLocaleString('en-US', { minimumFractionDigits: 2 });
            document.getElementById('sum-amount').innerText = sumTrip.toLocaleString('en-US', { minimumFractionDigits: 2 });
            document.getElementById('sum-ar-total').innerText = totalArAmt.toLocaleString('en-US', { minimumFractionDigits: 2 });

            tfoot.innerHTML = `
                <tr class="text-slate-900 border-t-2 border-slate-400 text-[12px]">
                    <td colspan="8" id="tf-desc-span" class="text-center font-bold tracking-wider">ยอดรวมทั้งสิ้น (GRAND TOTAL)</td>
                    
                    <td class="col-weight text-right px-1.5">${fmtMoney(sumWeight)}</td>
                    <td class="col-trip text-right px-1.5 bg-blue-100 text-blue-900 text-[13px]">${fmtMoney(sumTrip)}</td>
                    
                    <td class="col-port text-right px-1.5">${fmtMoney(sumPort)}</td>
                    <td class="col-deposit text-right px-1.5">${fmtMoney(sumDeposit)}</td>
                    <td class="col-lift text-right px-1.5">${fmtMoney(sumLift)}</td>
                    <td class="col-shore text-right px-1.5">${fmtMoney(sumShore)}</td>
                    
                    <td class="col-tax text-right px-1.5 bg-slate-200 text-slate-600">${fmtMoney(sumVatPort)}</td>
                    <td class="col-tax text-right px-1.5 bg-slate-200 text-slate-600">${fmtMoney(sumVatLift)}</td>
                    <td class="col-tax text-right px-1.5 bg-slate-200 text-slate-600">${fmtMoney(sumVatShore)}</td>
                    
                    <td class="text-right px-1.5 text-[10px] text-red-600 font-bold bg-red-50/50">${totalVatAll > 0 ? totalVatAll.toLocaleString('en-US', {minimumFractionDigits: 2}) : ''}</td>
                </tr>
            `;

            invoicePrintColumns.apply();
        }

