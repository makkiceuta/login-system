const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const path = require('path');

const app = express();

// إعدادات السيرفر
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));

// إعدادات الجلسة
app.use(session({
    secret: 'my-secret-key-123',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 }
}));

// 1. تصميم المستخدم والطلب
const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    balance: { type: Number, default: 0 }
});
const User = mongoose.model('User', userSchema);

const orderSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    service: { type: String, required: true },
    imei: { type: String, required: true },
    status: { type: String, default: 'قيد الانتظار' },
    createdAt: { type: Date, default: Date.now }
});
const Order = mongoose.model('Order', orderSchema);

// 2. مسارات المصادقة
app.post('/api/register', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) return res.status(400).json({ success: false, message: 'الرجاء إدخال جميع البيانات' });
        const existingUser = await User.findOne({ username });
        if (existingUser) return res.status(400).json({ success: false, message: 'اسم المستخدم موجود بالفعل' });

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ username, password: hashedPassword });
        await newUser.save();
        res.json({ success: true, message: 'تم إنشاء الحساب بنجاح!' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'حدث خطأ في السيرفر' });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        const user = await User.findOne({ username });
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ success: false, message: 'اسم المستخدم أو كلمة المرور خاطئة' });
        }
        req.session.user = { id: user._id, username: user.username };
        res.json({ success: true, message: 'تم تسجيل الدخول بنجاح!' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'حدث خطأ في السيرفر' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true, message: 'تم تسجيل الخروج' });
});

app.get('/api/me', (req, res) => {
    if (req.session.user) res.json({ loggedIn: true, user: req.session.user });
    else res.json({ loggedIn: false });
});

// 3. مسارات الرصيد والمحفظة
app.get('/api/balance', async (req, res) => {
    if (!req.session.user) return res.status(401).json({ success: false });
    try {
        const user = await User.findById(req.session.user.id);
        res.json({ success: true, balance: user.balance });
    } catch (error) {
        res.status(500).json({ success: false, message: 'حدث خطأ' });
    }
});

app.post('/api/charge', async (req, res) => {
    if (!req.session.user) return res.status(401).json({ success: false });
    try {
        const user = await User.findById(req.session.user.id);
        user.balance += 50;
        await user.save();
        res.json({ success: true, balance: user.balance, message: 'تم شحن 50$ بنجاح' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'حدث خطأ' });
    }
});

// 4. مسارات الطلبات
app.post('/api/orders', async (req, res) => {
    if (!req.session.user) return res.status(401).json({ success: false, message: 'يجب تسجيل الدخول أولاً' });
    try {
        const { service, imei } = req.body;
        if (!service || !imei) return res.status(400).json({ success: false, message: 'الرجاء إدخال جميع البيانات' });

        let price = 0;
        if (service === 'فك قفل سامسونج') price = 10;
        else if (service === 'فك قفل آيفون') price = 15;
        else if (service === 'استعلام IMEI') price = 2;

        const user = await User.findById(req.session.user.id);
        if (!user) return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });

        if (user.balance < price) {
            return res.status(400).json({ success: false, message: `رصيدك غير كافٍ. تحتاج ${price}$، ورصيدك ${user.balance}$` });
        }

        user.balance -= price;
        await user.save();

        const newOrder = new Order({ user: user._id, service, imei });
        await newOrder.save();

        res.json({ success: true, message: `تم الطلب بنجاح! تم خصم ${price}$ من رصيدك.` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'حدث خطأ في السيرفر' });
    }
});

app.get('/api/orders', async (req, res) => {
    if (!req.session.user) return res.status(401).json({ success: false, message: 'غير مصرح' });
    try {
        const orders = await Order.find({ user: req.session.user.id }).sort({ createdAt: -1 });
        res.json({ success: true, orders });
    } catch (error) {
        res.status(500).json({ success: false, message: 'حدث خطأ في السيرفر' });
    }
});

// 5. الصفحات المحمية
app.get('/dashboard', (req, res) => {
    if (!req.session.user) return res.redirect('/login.html');
    res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/', (req, res) => res.redirect('/login.html'));

// 6. الاتصال بقاعدة البيانات (المتغير من Vercel)
const mongoURI = process.env.MONGO_URI || "mongodb+srv://makkimousswi87_db_user:e0uhmffUZou2xqFz@cluster0.207c0fr.mongodb.net/?retryWrites=true&w=majority";

mongoose.connect(mongoURI)
    .then(() => {
        console.log('✅ تم الاتصال بقاعدة البيانات بنجاح!');
    })
    .catch((err) => console.error('❌ فشل الاتصال:', err.message));

// التعديل الأهم: تشغيل السيرفر محلياً، وتصدير التطبيق لـ Vercel
if (process.env.NODE_ENV !== 'production') {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => console.log(`✅ السيرفر يعمل على المنفذ ${PORT}`));
}

module.exports = app;