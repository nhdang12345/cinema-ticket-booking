// Mã cấp tỉnh theo Quyết định 19/2025/QĐ-TTg. Cột city dùng tên ngắn cho bộ lọc hiện có.
export const provinces = [
  [1, 'Hà Nội'], [4, 'Cao Bằng'], [8, 'Tuyên Quang'], [11, 'Điện Biên'],
  [12, 'Lai Châu'], [14, 'Sơn La'], [15, 'Lào Cai'], [19, 'Thái Nguyên'],
  [20, 'Lạng Sơn'], [22, 'Quảng Ninh'], [24, 'Bắc Ninh'], [25, 'Phú Thọ'],
  [31, 'Hải Phòng'], [33, 'Hưng Yên'], [37, 'Ninh Bình'], [38, 'Thanh Hóa'],
  [40, 'Nghệ An'], [42, 'Hà Tĩnh'], [44, 'Quảng Trị'], [46, 'Huế'],
  [48, 'Đà Nẵng'], [51, 'Quảng Ngãi'], [52, 'Gia Lai'], [56, 'Khánh Hòa'],
  [66, 'Đắk Lắk'], [68, 'Lâm Đồng'], [75, 'Đồng Nai'], [79, 'Hồ Chí Minh'],
  [80, 'Tây Ninh'], [82, 'Đồng Tháp'], [86, 'Vĩnh Long'], [91, 'An Giang'],
  [92, 'Cần Thơ'], [96, 'Cà Mau'],
];

// Chuyển các tài khoản mẫu theo đúng tỉnh/thành khi thay bộ B2 bằng bộ đặt vé.
export const demoCinemaReplacements = [
  {
    legacyId: '21000000-0000-4000-8000-000000000001',
    replacementId: '91000000-0000-4000-8000-00000000009e',
    userIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'],
  },
  {
    legacyId: '21000000-0000-4000-8000-000000000002',
    replacementId: '91000000-0000-4000-8000-000000000002',
    userIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'],
  },
];

const posterBase = 'https://lumiere-a.akamaihd.net/v1/images';

// Poster từ trang phim của Disney hoặc 20th Century Studios; mô tả được viết cho dữ liệu demo.
export const films = [
  {
    key: 1, title: 'Coco', duration: 106, releaseDate: '2017-10-27',
    poster: `${posterBase}/p_coco_19736_fd5fa537.jpeg`,
    genres: ['Hoạt hình', 'Gia đình', 'Giả tưởng'],
    synopsis: 'Miguel mơ làm nhạc sĩ dù gia đình cấm cậu chơi nhạc. Một chuyến đi đến thế giới tổ tiên đưa cậu đến gần bí mật đằng sau lời cấm ấy.',
  },
  {
    key: 2, title: 'Ratatouille', duration: 111, releaseDate: '2007-06-29',
    poster: `${posterBase}/p_ratatouille_19736_0814231f.jpeg`,
    genres: ['Hoạt hình', 'Hài', 'Gia đình'],
    synopsis: 'Chú chuột Remy có khứu giác tinh tế và muốn làm đầu bếp. Cơ hội đến khi chú hợp tác với Linguini, một nhân viên vụng về trong căn bếp danh tiếng ở Paris.',
  },
  {
    key: 3, title: 'Inside Out', duration: 95, releaseDate: '2015-06-19',
    poster: `${posterBase}/p_insideout_19751_af12286c.jpeg`,
    genres: ['Hoạt hình', 'Phiêu lưu', 'Gia đình'],
    synopsis: 'Khi Riley chuyển nhà, các cảm xúc trong đầu cô bé bất đồng về cách thích nghi. Vui Vẻ và Buồn Bã phải tìm đường trở lại trung tâm điều khiển.',
  },
  {
    key: 4, title: 'WALL·E', duration: 97, releaseDate: '2008-06-27',
    poster: `${posterBase}/p_walle_19753_69f7ff00.jpeg`,
    genres: ['Hoạt hình', 'Phiêu lưu', 'Khoa học viễn tưởng'],
    synopsis: 'Một robot dọn rác vẫn làm việc trên Trái Đất bị bỏ hoang. Cuộc gặp robot thăm dò EVE đưa WALL·E lên một con tàu mang theo tương lai của loài người.',
  },
  {
    key: 5, title: 'Up', duration: 96, releaseDate: '2009-05-29',
    poster: `${posterBase}/p_up_19753_e6f911e3.jpeg`,
    genres: ['Hoạt hình', 'Phiêu lưu', 'Gia đình'],
    synopsis: 'Ông Carl dùng bóng bay đưa ngôi nhà của mình lên trời để tới Nam Mỹ. Cậu hướng đạo Russell vô tình trở thành bạn đồng hành của ông.',
  },
  {
    key: 6, title: 'Soul', duration: 100, releaseDate: '2020-12-25',
    poster: `${posterBase}/p_soul_disneyplus_v2_20907_764da65d.jpeg`,
    genres: ['Hoạt hình', 'Tâm lý', 'Giả tưởng'],
    synopsis: 'Ngay trước buổi diễn jazz quan trọng, Joe Gardner lạc vào nơi các linh hồn chuẩn bị xuống Trái Đất. Anh cùng linh hồn số 22 tìm cách trở về cuộc sống của mình.',
  },
  {
    key: 7, title: 'Avatar', duration: 161, releaseDate: '2009-12-18',
    poster: `${posterBase}/avatar_800x1200_208c9665.jpeg`,
    genres: ['Hành động', 'Phiêu lưu', 'Khoa học viễn tưởng'],
    synopsis: 'Cựu lính thủy đánh bộ Jake Sully dùng cơ thể avatar để tiếp xúc với người Na’vi trên Pandora. Khi hiểu thêm về họ, anh phải lựa chọn giữa nhiệm vụ và việc bảo vệ vùng đất này.',
  },
  {
    key: 8, title: 'The Martian', duration: 141, releaseDate: '2015-10-02',
    poster: `${posterBase}/image_a119dd78.jpeg`,
    genres: ['Phiêu lưu', 'Khoa học viễn tưởng', 'Tâm lý'],
    synopsis: 'Bị bỏ lại trên Sao Hỏa sau một trận bão, phi hành gia Mark Watney phải tự xoay xở với vật tư ít ỏi và tìm cách báo cho Trái Đất biết mình còn sống.',
  },
  {
    key: 9, title: 'Free Guy', duration: 115, releaseDate: '2021-08-13',
    poster: `${posterBase}/p_20cs_freeguy_homeent_21930_49e74453.jpeg`,
    genres: ['Hành động', 'Hài', 'Phiêu lưu'],
    synopsis: 'Một nhân viên ngân hàng phát hiện mình là nhân vật nền trong trò chơi điện tử. Anh bắt đầu hành động trái với kịch bản để cứu thế giới đang có nguy cơ bị xóa.',
  },
  {
    key: 10, title: 'Ford v Ferrari', duration: 155, releaseDate: '2019-11-15',
    poster: `${posterBase}/image_a39a0e25.jpeg`,
    genres: ['Hành động', 'Tâm lý'],
    synopsis: 'Nhà thiết kế Carroll Shelby và tay đua Ken Miles cùng chế tạo một chiếc Ford đủ sức thách thức Ferrari tại cuộc đua Le Mans năm 1966.',
  },
];
