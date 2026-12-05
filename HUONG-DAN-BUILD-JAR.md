# Đóng gói JAR từ Studio trên Windows

Quy trình dùng file `vqsv-studio-mods.json` xuất từ web và `vqsv-6.jar` gốc để tạo một JAR mới. Các lệnh bên dưới chạy trong PowerShell.

## 1. Kiểm tra công cụ

Mở PowerShell để kiểm tra hai lệnh sau.

```powershell
Set-Location E:\modgame
node --version
jar --version
```

Bản Diepanan đã được build bằng **Node.js 22.22.2** và **JDK 21**. Nếu Windows báo thiếu lệnh `node` hoặc `jar`, cài Node.js 22 hoặc JDK 21 tương ứng, thêm vào `PATH` rồi mở lại PowerShell. Cần **Chrome** hoặc **Edge** khi đóng gói ảnh riêng của sủng vật. Công cụ chuyển ảnh sang PNG ngay trên máy.

Trong `E:\modgame`, cần có `vqsv-6.jar` gốc, `Dong-goi-JAR.cmd` và mã dự án trong các thư mục `tools`, `web`. Mỗi lần build đều dùng lại `vqsv-6.jar` làm đầu vào.

## 2. Lưu cấu hình trên web

1. Nếu bạn vừa sửa ảnh, khung hình hoặc chỉ số của Diepanan, vào **Sủng vật → Diepanan** rồi bấm **Lưu hồ sơ**. Trong **Hình ảnh**, dùng **Kích cỡ trong trận** để đặt chiều cao chuẩn cho tư thế **Đứng** và bật **Xem trước JAR** để xem trong khung 240 × 320. Studio và JAR dùng cùng tỉ lệ căn ảnh theo chân cho cả ảnh tĩnh, ra đòn và trúng đòn.
2. Vào **Mod → Khi chơi mới → Sủng vật**. Chọn **Diepanan**, nhập cấp **5**, đặt **Vị trí ban đầu** là **Đội hình**, rồi bấm **Thêm vào đội hình bản nháp**. Lặp lại cho **mada**, chọn cấp **5** và **Đội hình**. Giữ một dòng cho mỗi con nếu chỉ muốn nhận mỗi con một lần.
3. Nếu muốn dùng hệ và chiêu mới, thêm chúng trong **Kho Kỹ năng → Quản lý hệ và chiêu**. Trong **Sủng vật → Kỹ năng & hiệu ứng**, chọn nhóm học, chiêu khởi đầu, cấp học cụ thể hoặc **Tắt học mới** cho từng chiêu rồi lưu hồ sơ.
   Để đưa ảnh và video vào JAR, mở **Kho Kỹ năng → Hồ sơ chiêu → Sửa hình ảnh**. Chọn hoặc tải biểu tượng, tải video để Studio tách khung, chọn vị trí hiệu ứng rồi bấm **Lưu hình ảnh** trước khi xuất JSON.
4. Muốn lặp lại số dư của bản thử, đặt vàng và huy chương ở chế độ **Cộng thêm** với số lượng **999.999** mỗi loại. Kiểm tra danh sách bản nháp rồi bấm **Lưu khởi đầu**.
5. Vào **Nhập & Xuất → Xuất JSON**. Chép file vừa tải vào `E:\modgame` với đúng tên `vqsv-studio-mods.json`. Nếu trình duyệt tải về tên `vqsv-studio-mods (1).json`, đổi tên bản mới trước khi build. Có thể giữ bản JSON cũ bằng một tên khác để dùng lại cấu hình trước.

## 3. Tạo JAR mới

**Cách bấm chuột**

1. Mở `E:\modgame` trong File Explorer.
2. Chạy `Dong-goi-JAR.cmd`.
3. Bấm **1** để đóng gói các thay đổi JAR hỗ trợ, gồm Diepanan, mada và số dư khởi đầu trong cấu hình hiện tại. Mục **2** dành cho bản chỉ chỉnh vàng và huy chương.
4. Đợi dòng **JAR mới** rồi mở đúng file ở đường dẫn đó. Script tự chọn tên còn trống, chẳng hạn `vqsv-build-01.jar` hoặc `vqsv-build-02.jar`.

**Cách đặt tên file trong PowerShell**

```powershell
Set-Location E:\modgame
node .\tools\repack_jar.mjs .\vqsv-studio-mods.json .\vqsv-diepanan-mada.jar .\vqsv-6.jar
```

Đổi `vqsv-diepanan-mada.jar` thành tên mới ở mỗi lần build. Công cụ dừng nếu tên đầu ra đã tồn tại.

## 4. Cài và kiểm tra bản vừa build

1. Chép JAR mới sang điện thoại nếu cần. Trong **J2ME Loader**, dùng nút **+** để nhập file JAR vừa tạo.
2. Với gói có nhiều loài tùy chỉnh, mở bản **Vuong Quoc Sung Vat - Studio** có mã ở cuối tên và chọn **Chơi mới**. Bản này dùng kho save riêng. Save của JAR gốc và bản Studio cũ vẫn nằm ở ứng dụng tương ứng.
3. Chọn một pet theo cốt truyện ở **Thủy Mộc Thôn**. Đội hình sẽ có **Diepanan cấp 5**, **mada cấp 5** theo thứ tự cấu hình và pet cốt truyện.
4. Với JSON đã dùng cho bản `vqsv-diepanan-studio.jar`, số dư khởi đầu là **1.000.999 vàng** (gồm 1.000 vàng gốc) và **999.999 huy chương**.
5. Vào trận với đối thủ sống đủ lâu để đánh trả. So sánh vị trí chân của Diepanan khi **Đứng**, **Ra đòn** và **Trúng đòn**, rồi lưu và mở lại để kiểm tra đội hình. Nếu chưa gán bộ Trúng đòn, JAR dùng ảnh tĩnh đã căn.

## Bản thử hệ và chiêu của Diepanan

- Diepanan dùng hệ **Tinh Quang** và bắt đầu ở cấp 5 với **Tinh Quang Trảm**, 22 lượt dùng.
- **Vũ Điệu Tinh Vân** mở ở cấp **17** theo cấu hình riêng của loài. **Phong Ấn Tinh Tú** được đặt **Tắt học mới**.
- Chiêu mới dùng tác dụng của mẫu JAR đã chọn. Nếu có ảnh riêng, JAR hiện biểu tượng trong danh sách chiêu khi đánh và học chiêu. Nếu có video riêng, JAR phát các khung từ JSON theo tốc độ và vị trí đã lưu. Hệ mới được tính trung tính trong chiến đấu và dùng nhóm tra cứu của hệ Phong trong sổ gốc.
- Đội hình đầu game có tối đa 5 pet tùy chỉnh ngoài pet cốt truyện. Loài thêm mới giữ hệ chiến đấu được chọn và được tra cứu trong nhóm Phong của sổ JAR. Bảng JAR có tối đa 58 mã chiêu thêm, kể cả các chiêu đã ẩn. Mỗi hiệu ứng có tối đa 32 khung, mỗi khung từ 40 đến 1.000 ms.
- Khi build lại cùng danh mục Diepanan có hệ và chiêu riêng, bản mới vẫn dùng vùng lưu **Studio Skills**. JAR đóng gói các ảnh cần dùng trong trận. Giữ file JSON để sửa và build lại.

Có thể tạo bộ **Trúng đòn** thử từ khung **Đứng** đầu tiên đã có nền trong suốt. Chạy trên PowerShell 7 rồi dùng JSON đầu ra để build. Đổi tên đầu ra nếu đã có file cùng tên.

```powershell
.\tools\Tao-khung-trung-don.ps1 -InputJson .\vqsv-studio-mods.json -OutputJson .\vqsv-diepanan-trung-don.json -PetId 101
node .\tools\repack_jar.mjs .\vqsv-diepanan-trung-don.json .\vqsv-diepanan-ba-tu-the.jar .\vqsv-6.jar
```

## Xuất NPC, cổng và nhiệm vụ

1. Trong **Quản lý Map**, chọn map và ô đi được. Dùng lớp **NPC** để đặt nhân vật, chọn sprite JAR và nhập hội thoại. Có thể chọn hội thoại có sẵn trong phần cấu hình NPC.
2. Dùng lớp **Cổng** để đặt điểm đi và chọn map, cột, hàng của điểm đến. Muốn đi hai chiều, đặt thêm cổng chiều ngược lại tại một ô khác điểm đáp. Công cụ báo lỗi nếu trùng đối tượng gốc hoặc map có nhiều phòng trong JAR, vì JSON hiện chỉ ghi mã map.
3. Nếu NPC giao nhiệm vụ, nhập tên, map cần đến và số vàng. Nói chuyện để nhận, đến map đích rồi quay lại nhận vàng và một huy chương. Tiến độ nằm trong save của bản Studio. Theo dõi bằng hội thoại của NPC.
4. **Nhập & Xuất → Xuất JSON**, rồi đóng gói từ `vqsv-6.jar` như ở mục 3. JAR có NPC hoặc cổng được gắn một tên Studio và vùng save riêng. Khi thay cấu hình NPC hoặc cổng, bản mới có mã khác. Mở lại JAR tương ứng để dùng save đã có.

Trong **Cốt truyện**, chọn NPC hoặc tạo nhiệm vụ rồi mở **Sủng vật trong nhiệm vụ**. Bạn có thể chọn một pet cần giao từ đội hình, một pet của NPC để giao chiến và một pet thưởng. Sau khi tới bản đồ yêu cầu, nếu có trận đấu thì phải thắng rồi nói chuyện lại để trả nhiệm vụ. Pet thưởng vào đội hình hoặc ngân hàng. Nhiệm vụ chờ nếu chưa đủ điều kiện hoặc hết chỗ nhận thưởng.

Phạm vi hiện tại gồm NPC dùng sprite JAR, hội thoại, cổng một chiều theo tọa độ và nhiệm vụ đi–về có thể gắn pet. Ảnh NPC tải riêng, nhật ký nhiệm vụ gốc và phần mở khóa đi dưới nước của ví dụ web chưa được xuất theo nhánh này.

## Quản lý các bảng gốc trong Studio

Trong **Dữ liệu JAR → Danh mục quản lý**, mở tab có chức năng cần sửa. Để xem hoặc chỉnh trực tiếp bản ghi gốc, mở **Tệp và bản ghi**, chọn nhóm rồi tìm theo tên hoặc đường dẫn.

- Trong **Cảnh và sự kiện**, chọn cảnh và phòng rồi mở **Sửa hội thoại trong phòng**. Studio giữ nguyên mã nhân vật, sự kiện và các tham số dùng cho trận đấu.
- Trong **Bảng dữ liệu**, có thể sửa nội dung nhiệm vụ chính, nhiệm vụ bảng tin, tọa độ chiến đấu, vị trí số sát thương, màu nền và quyền cưỡi theo phòng.
- Bấm **Lưu bản ghi** để đưa thay đổi vào gói mod. **Khôi phục gốc** bỏ phần sửa của bản ghi đang mở. Chọn **Nhập & Xuất → Xuất JSON**, rồi dùng JSON đó để build từ `vqsv-6.jar`.
- Tệp ghi **Tra cứu** có thể xem hoặc tải về để đối chiếu. Mục này gồm các bảng điều kiện, mã sự kiện, âm thanh, giao diện và tài nguyên chưa có trình chỉnh sửa riêng.

Các mục này thay giá trị tại đúng mã gốc. Chúng giữ số bản ghi, thứ tự và liên kết hiện có để các save cũ vẫn đọc được. Nếu gói đồng thời thêm NPC hoặc cổng, JAR vẫn dùng kho save riêng theo mục trên.

## Nếu build bị lỗi

- **Không tìm thấy JSON** — Kiểm tra tên và ngày sửa của `E:\modgame\vqsv-studio-mods.json`. Dùng gói từ nút **Xuất JSON** của Studio.
- **JAR đầu vào không khớp** — Dùng `vqsv-6.jar` gốc. Nếu chạy PowerShell, kiểm tra lại đường dẫn cuối cùng trong lệnh.
- **Cấu hình sủng vật chưa hỗ trợ** — Loài mới cần ảnh chiến đấu, chiêu khởi đầu hợp lệ và được gán vào đội hình khi chơi mới. Với hệ tự tạo, cần ít nhất một chiêu khả dụng thuộc hệ đó.
- **Không tìm thấy trình duyệt để chuyển ảnh** — Nếu Chrome nằm ở vị trí khác, đặt đường dẫn đến file `chrome.exe` trước khi chạy lại lệnh.

  ```powershell
  $env:CHROME_PATH = 'D:\TrinhDuyet\Chrome\Application\chrome.exe'
  ```

- **Đã build nhưng chưa thấy Diepanan** — Kiểm tra bạn đã dùng mục **1**, nhập đúng JAR mới và đi qua đoạn chọn sủng vật trong lượt **Chơi mới**.
