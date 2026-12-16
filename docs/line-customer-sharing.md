# เชื่อมต่อ LINE และส่งหน้าติดตามงานให้ลูกค้า

## สิ่งที่ทำได้

1. **หลังบ้าน → เชื่อมต่อ LINE / ตั้งค่า OA** (`admin-line.html`)
   - เพิ่ม OA ตามจริง กรอกชื่อ, Channel ID, access token, Channel secret
   - บันทึกแล้วตรวจบัญชีด้วย LINE Bot Info ไม่ส่งข้อความทดสอบ
   - แสดงบัญชีที่ตรวจได้, Webhook URL และปุ่มคัดลอก
   - แยกเปิด/ปิดช่องทาง, รับผู้ติดต่อใหม่, และส่งข้อความ
   - ค่าลับเข้ารหัส AES-256-GCM ในฐานข้อมูล เว้นช่องว่างใช้ค่าเดิม ไม่แสดงค่าลับเดิมกลับหน้าเว็บ
2. **หน้าแรก → จับคู่ลูกค้า LINE** (`line-customers.html`) แยกสำหรับพนักงานที่ได้รับสิทธิ์ `line_customers`
   - ลูกค้าเพิ่มเพื่อน OA หรือเชิญ OA เข้ากลุ่มแล้วส่งข้อความ
   - Webhook ตรวจลายเซ็นจาก bytes เดิมก่อนอ่าน JSON เก็บเพียง metadata ไม่เก็บข้อความหรือ reply token
   - ผู้รับใหม่เริ่มเป็น “ยังไม่จับคู่” และปิดใช้งาน ผู้ได้รับสิทธิ์ตั้งชื่อ เลือกลูกค้า แล้วเปิดใช้งาน หน้านี้ไม่เห็นค่าลับ OA และไม่แก้ผู้รับประเภทกลุ่มภายใน
   - ผู้รับ LINE หนึ่งรายผูกได้หนึ่งลูกค้า ลูกค้าหนึ่งรายมีผู้รับส่วนตัว/กลุ่มหลายรายได้
   - ปุ่มดึงชื่อจาก LINE ช่วยระบุผู้ใช้หรือกลุ่ม ไม่ต้องเดา external ID
3. **จัดรถ → ส่งสรุปให้ลูกค้า** (`line-share.html`)
   - เปิดเป็นป๊อปอัปในหน้าจัดรถ ไม่เปลี่ยนหน้าหลัก ปิดด้วยปุ่ม “ปิด” หรือ Escape แล้วกลับไปตารางตำแหน่งเดิม
   - ใช้หน้าส่งสรุปเดิมภายในป๊อปอัป มี “เปิดหน้าเต็ม” หากต้องการใช้แยกแท็บ
   - บันทึกข้อมูลที่กำลังแก้ก่อนเปิดหน้าส่ง
   - ถ้ามีแถวติ๊ก ใช้แถวที่ติ๊ก มิฉะนั้นใช้แถวตามตัวกรอง ต้องเป็นลูกค้าเดียว
   - เติมลูกค้าและ Booking ให้ เลือกผู้รับที่จับคู่ไว้ ดูตัวอย่าง แล้วสร้างลิงก์
   - คัดลอกลิงก์เอง หรือกดส่ง LINE อย่างชัดเจน ไม่มีการส่งอัตโนมัติจากการบันทึก/ดูตัวอย่าง
   - ข้อความ LINE เป็น Flex Message โทนฟ้าแบรนด์ TERN (หัว `#0F4C81`, ปุ่ม `#0284C7`, พื้นตัวนับฟ้าอ่อน) แสดงชื่อลูกค้า จำนวน Booking/เที่ยวค้าง/เที่ยวเสร็จ เปอร์เซ็นต์ และความคืบหน้า PICK UP / DELIVERY / RETURN
   - แสดงรายละเอียดไม่เกิน 5 Booking ในการ์ด พร้อมจำนวนที่เหลือและปุ่มเปิดดูทั้งหมด ตัวอย่างในเว็บใช้ชุดข้อมูลเดียวกับข้อความ LINE ไม่แสดงการเงิน
   - มีประวัติลิงก์ล่าสุด เปิดลิงก์เดิมได้ แอดมินยกเลิกลิงก์ได้
4. **หน้าลูกค้า** (`customer-monitor.html`)
   - การ์ดสรุป Booking, เสร็จ/ทั้งหมด, PICK UP / DELIVERY / RETURN และรายละเอียดเที่ยว/เบอร์ตู้
   - ไม่มีรายได้ ต้นทุน IV/AR หรือข้อมูลลูกค้ารายอื่น
   - ใช้ลิงก์แบบ token สุ่ม 256 บิต ไม่รับ Booking/customer/filter จากลูกค้า
   - Booking จบ 8/15 ยังแสดง จบครบ 15/15 จึงหาย หากรวมหลาย Booking เหลือเฉพาะที่ยังค้าง
   - เมื่อหน้า/API ตรวจพบ Booking จบครบ จะบันทึกหมดอายุไว้ เปิดเที่ยวกลับมาไม่ทำให้ลิงก์เดิมกลับมาใช้ได้ ต้องสร้างลิงก์ใหม่
   - หมดอายุทั้งลิงก์เมื่อไม่มี Booking ค้าง ปุ่มรีเฟรชและการโหลดซ้ำเข้าข้อมูลเดิมไม่ได้
   - อัปเดตทุก 30 วินาที และกดอัปเดตเองได้ ตรวจสิทธิ์และสถานะงานซ้ำที่ Backend ทุกครั้ง

ผู้ที่มีลิงก์สามารถดูข้อมูลที่กำหนดได้โดยไม่ล็อกอิน จึงควรส่งเฉพาะผู้รับที่ต้องการ ลิงก์ไม่ได้ผูกกับตัวตน LINE Login

## ตั้งค่าก่อนใช้จริง

**ยังไม่รัน SQL บน Neon อัตโนมัติ** ให้รันตามลำดับ:

1. migration เดิม 001–014 ที่ระบบใช้อยู่
2. `sql/015-line-messaging.sql` (หากรันแล้วไม่ต้องซ้ำ)
3. `sql/016-line-customer-sharing.sql`

016 เพิ่มเฉพาะตาราง LINE เชื่อมต่อและลิงก์ลูกค้า ไม่แก้ Booking/Order/การเงิน รันซ้ำได้โดยไม่ล้างข้อมูล

บน Vercel เพิ่ม `LINE_CREDENTIALS_KEY` เป็นกุญแจสุ่ม 32 ไบต์แบบ Base64 และ `PUBLIC_APP_URL=https://tern-tms-web-ecru.vercel.app` แล้ว redeploy กุญแจใช้เฉพาะเซิร์ฟเวอร์ ห้ามใส่ใน JavaScript ฝั่งเว็บหรือ Git

สร้างกุญแจด้วยคำสั่งนี้ในเครื่อง แล้วนำผลไปเก็บใน Vercel และสำรองในที่เก็บรหัสที่ปลอดภัย:

```sh
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"
```

ถ้าเปลี่ยนกุญแจโดยไม่ย้ายข้อมูลเข้ารหัส ค่าลับ/ลิงก์เดิมจะอ่านไม่ได้ อย่าใช้ Channel secret แทนกุญแจนี้ โค้ดไม่ใช้ access token ที่เคยส่งในแชต

จากนั้น:

1. ล็อกอินแอดมิน → ตั้งค่า LINE → เพิ่ม OA และบันทึก; ให้สิทธิ์ “จับคู่ลูกค้า LINE” ในกลุ่มสิทธิ์แก่พนักงานที่ดูแล
2. คัดลอก Webhook URL ไปที่ Messaging API ของ Channel ใน LINE Developers เปิด Use webhook และกด Verify
3. เปิด Allow bot to join group chats หากส่งเข้ากลุ่ม
4. ให้ผู้รับเพิ่มเพื่อน/เชิญเข้ากลุ่มและทัก → กลับมาดึงรายชื่อ/ชื่อ → จับคู่ลูกค้าและเปิดผู้รับ
5. เปิด “ส่งข้อความหาลูกค้าจริง” เฉพาะช่องทางที่ต้องการ แล้วเลือก Booking / ดูตัวอย่าง / กดส่ง

การบันทึก OA ตรวจ token ผ่าน Bot Info ส่วน Channel secret จะยืนยันการใช้จริงเมื่อ LINE ส่ง Webhook ที่ลายเซ็นถูกต้อง

## การส่งและทดสอบ

- ใช้ push API พร้อม retry key เดิมต่อหนึ่งลิงก์ บันทึกงานส่งและหมายเลขลองส่งก่อนเรียก LINE
- หากส่งสำเร็จแล้ว กดส่งซ้ำคืนผลเดิม ไม่ส่งซ้ำ หาก timeout ลองใหม่ด้วย retry key เดิมภายใน 24 ชั่วโมง
- “LINE รับคำขอแล้ว” ไม่ได้แปลว่าลูกค้าได้รับหรืออ่านข้อความแล้ว
- ไม่มี scheduler หรือการส่งรายงานภายในอัตโนมัติในรอบนี้ แม้จะเตรียมจับคู่ผู้รับประเภทกลุ่มภายในได้
- ไม่ได้ส่งข้อความ LINE จริงระหว่างพัฒนา ทดสอบด้วย provider จำลองและ PostgreSQL ชั่วคราว

```sh
npm test
node tests/run-line-sharing.cjs <path-to-installed-@electric-sql/pglite>
```

## ไฟล์หลัก

- `routes/line-admin.js`, `public/admin-line.html`, `public/js/line-admin.js`: ตั้งค่าช่องทาง OA สำหรับแอดมิน
- `routes/line-recipients.js`, `lib/line-recipients.js`, `public/line-customers.html`, `public/js/line-customers.js`: จับคู่ลูกค้า LINE สำหรับพนักงานที่ได้รับสิทธิ์
- `routes/line-webhook.js`: รับเหตุการณ์ LINE ก่อน JSON parser
- `routes/line-sharing.js`, `lib/line-shares.js`: กำหนดขอบเขตลิงก์และการหมดอายุ
- `lib/line-monitor.js`: SQL และข้อมูลสรุปที่เปิดเผยให้ลูกค้าเท่านั้น
- `lib/line-core.js`: เข้ารหัส/ถอดรหัส, transaction และคำขอไป LINE
- `lib/line-send.js`: จองงานส่ง, ใช้ retry key และเก็บผล
- `public/line-share.html`, `public/js/line-share.js`: เลือก Booking / preview / ส่ง
- `public/js/line-message.js`, `public/css/line-message.css`: สร้าง JSON ของ Flex Message และแสดงตัวอย่างการ์ดจากรูปแบบข้อมูลเดียวกัน
- `public/js/modules/booking/workspace-line-share.js`, `public/css/dispatch-line-share.css`: ป๊อปอัปจากหน้าจัดรถ เก็บตัวกรอง/ตำแหน่งตาราง และคงคำขอที่กำลังส่งไว้เมื่อปิดหน้าต่าง
- `public/customer-monitor.html`, `public/js/customer-monitor.js`, `public/js/line-monitor-view.js`: หน้าที่ลูกค้าเห็น
- `sql/016-line-customer-sharing.sql`: migration เพิ่มเติม

อ้างอิง LINE: [ลายเซ็น Webhook](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/), [รับเหตุการณ์](https://developers.line.biz/en/docs/messaging-api/receiving-messages/), [ใช้ retry key](https://developers.line.biz/en/docs/messaging-api/retrying-api-request/), [Messaging API](https://developers.line.biz/en/reference/messaging-api/)
