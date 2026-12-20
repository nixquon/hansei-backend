var express = require('express');
var mysql = require('mysql');
var router = express.Router();
var fs = require('fs');
var path = require('path');
var crypto = require('crypto'); // 댓글 기능 추가를 위한 crypto 모듈 추가

// db createConnection
var client = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT,
  dateStrings: true // date 표시 형식 문제 해결을 위해 string으로 받음
});

// 테이블 생성 쿼리(IF NOT EXISTS)
var createTable = function(){
  client.query(`CREATE TABLE IF NOT EXISTS book (
                book_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, 
                title VARCHAR(100) NOT NULL, 
                author VARCHAR(30) NOT NULL, 
                publisher VARCHAR(30) NOT NULL, 
                pub_date DATE NOT NULL, 
                tot_page INT NOT NULL, 
                isbn VARCHAR(15) NOT NULL, 
                price int NOT NULL, 
                image VARCHAR(100) NOT NULL)`, (err, result)=>{
    if(err){
      console.log(err);
      return;
    }
    console.log("book table created or already exists");
  });
  client.query(`CREATE TABLE IF NOT EXISTS book_review (
                review_no INT NOT NULL AUTO_INCREMENT PRIMARY KEY, 
                writer VARCHAR(30) NOT NULL, 
                password VARCHAR(64) NOT NULL, # 추가 기능(댓글 수정, 삭제)를 위한 password 추가
                content VARCHAR(500) NOT NULL, 
                book_id INT NOT NULL, 
                FOREIGN KEY (book_id) REFERENCES book(book_id))`, (err, result)=>{
    if(err){
      console.log(err);
      return;
    }
    console.log("book_review table created or already exists");
  });
}

// 도서 read
router.get('/', function(req, res, next) {
  createTable(); // 테이블 생성(IF NOT EXISTS)
  client.query("SELECT * FROM book", (err, result)=>{
    if(err){
      console.log(err);
      res.status(500).send("booklist query error");
      return;
    }
    res.render('book_list', { title: '보유 도서 목록', data: result });
  });
});

// 도서 create
router.get('/insert', function(req, res, next) {

  res.render('book_insert', { title: '데이터 추가 페이지' });
});

router.post('/insert', function(req, res, next) { // body에서 데이터를 받아와서 db에 insert
  var { title, author, publisher, pub_date, isbn, tot_page, price } = req.body;
  var image = req.files.book_image;
  if(image && image.size > 0){ // image 파일을 isbn.확장자 형식으로 업로드 처리
    var ext = path.extname(image.path);
    var fileName = String(isbn) + ext;
    if(image.type.indexOf("image") != -1){
        var outputPath = path.join(req.app.get('imageDir'), fileName);
        fs.rename(image.path, outputPath, (err)=>{
          if(err){
            console.log(err);
            res.status(500).send("Image upload error");
            return;
          }
          client.query("INSERT INTO book (title, author, publisher, pub_date, tot_page, isbn, price, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 
          [title, author, publisher, pub_date, tot_page, isbn, price, fileName], (err, result)=>{
            if(err){
              console.log(err);
              res.status(500).send("book insert query error");
              return;
            }
            res.redirect('/');
          });
        })
    } else{
        fs.unlink(imgFile.path, (err)=>{
            res.status(400).send("Bad image file");
        })
    }
  } else{
    res.status(400).send("Not image file");
  }
});

// 도서 update
router.get('/edit/:id', function(req, res, next) { // book_id로 db에서 데이터를 받아와서 edit 페이지 동적 렌더링
  client.query("SELECT * FROM book WHERE book_id = ?", [req.params.id], (err, result) => {
    if(err){
      console.log(err);
      res.status(500).send("book edit query error");
      return;
    }
    res.render('book_edit', { title: '데이터 수정 페이지', data: result[0] });
  });
});

router.post('/edit/:id', function(req, res, next) { // body에서 데이터를 받아서 UPDATE
    var { title, author, publisher, pub_date, isbn, tot_page, price } = req.body;
    client.query("UPDATE book SET title = ?, author = ?, publisher = ?, pub_date = ?, tot_page = ?, isbn = ?, price = ? WHERE book_id = ?", 
    [title, author, publisher, pub_date, tot_page, isbn, price, req.params.id], (err, result)=>{
      if(err){
        console.log(err);
        res.status(500).send("book update query error");
        return;
      }
      res.redirect('/');
    });
});

// 도서 delete (리뷰 포함)
router.get('/delete/:id', function(req, res, next) { 
  client.query("DELETE FROM book_review WHERE book_id = ?", [req.params.id], (err) => {
    if (err) {
      console.log(err);
      res.status(500).send("book review delete query error");
      return;
    }
    client.query("DELETE FROM book WHERE book_id = ?", [req.params.id], (err) => {
      if (err) {
        console.log(err);
        res.status(500).send("book delete query error");
        return;
      }
      res.redirect('/');
    });
  });
});

// 리뷰 read
router.get('/review/:id', function(req, res, next) { // db에서 book 정보와 book_id 일치하는 리뷰 데이터를 받아서 동적 랜더링
  client.query("SELECT * FROM book WHERE book_id = ?", [req.params.id], (err, bookResult) => {
    if (err) {
      console.log(err);
      res.status(500).send("book query error");
      return;
    }
    client.query("SELECT * FROM book_review WHERE book_id = ? ORDER BY review_no ASC", [req.params.id], (err, reviewResult) => {
      if (err) {
        console.log(reviewErr);
        res.status(500).send("review query error");
        return;
      }
      res.render('book_review', {
        title: '리뷰 작성 페이지',
        book: bookResult[0],
        reviews: reviewResult
      });
    });
  });
});

// 리뷰 create
router.post('/review/:id', function(req, res, next) { // 리뷰 입력
  var { writer, content, password } = req.body;

  if (!writer || !content || !password ) {
    res.status(400).send('작성자, 내용, 비밀번호를 입력하세요.');
    return;
  }
  passwordHash = crypto.createHash('sha256').update(password).digest('hex'); // 비밀번호 암호화
  client.query(
    "INSERT INTO book_review (writer, password, content, book_id) VALUES (?, ?, ?, ?)",
    [writer, passwordHash, content, req.params.id],
    (err) => {
      if (err) {
        console.log(err);
        res.status(500).send('review insert query error');
        return;
      }
      res.redirect('/review/' + req.params.id);
    }
  );

});

// !추가 기능!
// 리뷰 update
router.post('/review/:id/edit/:reviewNo', function(req, res, next) { // 리뷰 수정
  var { writer, content, password } = req.body;

  if (!writer || !content || !password) {
    res.status(400).send('작성자, 내용, 비밀번호를 입력하세요.');
    return;
  }
  client.query(
    "SELECT password FROM book_review WHERE review_no = ? AND book_id = ?",
    [req.params.reviewNo, req.params.id],
    (err, result) => {
      if (err) {
        console.log(err);
        res.status(500).send('review password query error');
        return;
      }

      var inputHash = crypto.createHash('sha256').update(password).digest('hex');
      if (inputHash !== result[0].password) {
        res.status(403).send('비밀번호가 일치하지 않습니다.');
        return;
      }
      client.query( // 수정
        "UPDATE book_review SET writer = ?, content = ? WHERE review_no = ? AND book_id = ?",
        [writer, content, req.params.reviewNo, req.params.id],
        (err) => {
          if (err) {
            console.log(err);
            res.status(500).send('review update query error');
            return;
          }
          res.redirect('/review/' + req.params.id);
        }
      );
    }
  );
});
// 리뷰 delete
router.post('/review/:id/delete/:reviewNo', function(req, res, next) { // 리뷰 삭제
  var password = req.body.password;

  if (!password) {
    res.status(400).send('비밀번호를 입력하세요.');
    return;
  }
  client.query(
    "SELECT password FROM book_review WHERE review_no = ? AND book_id = ?",
    [req.params.reviewNo, req.params.id],
    (err, result) => {
      if (err) {
        console.log(err);
        res.status(500).send('review password query error');
        return;
      }
      var inputHash = crypto.createHash('sha256').update(password).digest('hex');
      if (inputHash !== result[0].password) {
        res.status(403).send('비밀번호가 일치하지 않습니다.');
        return;
      }
      client.query( // 삭제
        "DELETE FROM book_review WHERE review_no = ? AND book_id = ?",
        [req.params.reviewNo, req.params.id],
        (err) => {
          if (err) {
            console.log(err);
            res.status(500).send('review delete query error');
            return;
          }
          res.redirect('/review/' + req.params.id);
        }
      );
    }
  );
});


module.exports = router;
