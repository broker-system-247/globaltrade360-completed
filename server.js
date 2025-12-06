const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const bodyParser = require('body-parser');
const nodemailer = require('nodemailer');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Connect to MongoDB (Free MongoDB Atlas)
const mongoURI = process.env.MONGODB_URI || 'mongodb+srv://username:password@cluster.mongodb.net/trading';
mongoose.connect(mongoURI);

// User Schema
const userSchema = new mongoose.Schema({
    username: { type: String, unique: true },
    email: { type: String, unique: true },
    password: String,
    googleId: String,
    balance: { type: Number, default: 0 },
    frozenBalance: { type: Number, default: 0 },
    totalProfit: { type: Number, default: 0 },
    totalLoss: { type: Number, default: 0 },
    trades: { type: Number, default: 0 },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    investmentPlans: [{
        name: String,
        amount: Number,
        profit: Number,
        startDate: Date,
        endDate: Date,
        active: Boolean
    }],
    portfolio: [{
        asset: String,
        amount: Number,
        buyPrice: Number,
        currentPrice: Number
    }],
    transactions: [{
        type: String,
        amount: Number,
        currency: String,
        address: String,
        status: String,
        date: Date
    }],
    messages: [{
        from: String,
        message: String,
        date: Date,
        read: Boolean
    }],
    isAdmin: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    lastLogin: Date,
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);

// Admin Settings Schema
const adminSchema = new mongoose.Schema({
    btcAddress: { type: String, default: 'bc1qn43jnkvzwjvjgdgawdx0cwm87zdatcfwrksvg2' },
    ethAddress: { type: String, default: '0xaf1472ff49814e1f71fe649b07eba7e80442d76e' },
    solAddress: { type: String, default: 'DAM1DXZj4Ec9CAwFYKgXeRJ5ERQeKvRTnYhDcfxjdPNB' },
    usdtEthAddress: { type: String, default: '0xaf1472ff49814e1f71fe649b07eba7e80442d76e' },
    usdtSolAddress: { type: String, default: 'DAM1DXZj4Ec9CAwFYKgXeRJ5ERQeKvRTnYhDcfxjdPNB' },
    adminBalance: { type: Number, default: 250000 },
    totalUsers: { type: Number, default: 0 },
    totalDeposits: { type: Number, default: 0 },
    totalWithdrawals: { type: Number, default: 0 },
    systemProfit: { type: Number, default: 0 }
});

const AdminSettings = mongoose.model('AdminSettings', adminSchema);

// Trade Schema
const tradeSchema = new mongoose.Schema({
    userId: String,
    asset: String,
    type: String,
    amount: Number,
    entryPrice: Number,
    exitPrice: Number,
    profit: Number,
    status: String,
    timestamp: Date
});

const Trade = mongoose.model('Trade', tradeSchema);

// Initialize Admin User
async function initializeAdmin() {
    const adminExists = await User.findOne({ username: 'globaltrade360' });
    if (!adminExists) {
        const hashedPassword = await bcrypt.hash('myhandwork2025', 10);
        const admin = new User({
            username: 'globaltrade360',
            email: 'stevenlogan362@gmail.com',
            password: hashedPassword,
            balance: 250000,
            isAdmin: true,
            isActive: true
        });
        await admin.save();
    }
    
    const settings = await AdminSettings.findOne();
    if (!settings) {
        const newSettings = new AdminSettings();
        await newSettings.save();
    }
}

// Email Transport
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// Authentication Middleware
const authenticate = async (req, res, next) => {
    try {
        const token = req.header('Authorization').replace('Bearer ', '');
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'trading-platform-secret');
        const user = await User.findOne({ _id: decoded._id });
        
        if (!user) {
            throw new Error();
        }
        
        req.user = user;
        req.token = token;
        next();
    } catch (error) {
        res.status(401).send({ error: 'Please authenticate.' });
    }
};

// Routes

// Register
app.post('/api/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        
        // Check if user exists
        const existingUser = await User.findOne({ $or: [{ email }, { username }] });
        if (existingUser) {
            return res.status(400).send({ error: 'User already exists' });
        }
        
        // Create user
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({
            username,
            email,
            password: hashedPassword,
            balance: 0,
            isActive: true
        });
        
        await user.save();
        
        // Update admin stats
        await AdminSettings.updateOne({}, { $inc: { totalUsers: 1 } });
        
        // Generate token
        const token = jwt.sign({ _id: user._id.toString() }, process.env.JWT_SECRET || 'trading-platform-secret');
        
        res.send({ user, token });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Login
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        
        // Check for admin login
        if (username === 'globaltrade360' && password === 'myhandwork2025') {
            let admin = await User.findOne({ username: 'globaltrade360' });
            if (!admin) {
                await initializeAdmin();
                admin = await User.findOne({ username: 'globaltrade360' });
            }
            
            const token = jwt.sign({ _id: admin._id.toString() }, process.env.JWT_SECRET || 'trading-platform-secret');
            return res.send({ user: admin, token, isAdmin: true });
        }
        
        // Regular user login
        const user = await User.findOne({ 
            $or: [{ email: username }, { username: username }] 
        });
        
        if (!user) {
            return res.status(400).send({ error: 'Invalid credentials' });
        }
        
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).send({ error: 'Invalid credentials' });
        }
        
        // Update last login
        user.lastLogin = new Date();
        await user.save();
        
        const token = jwt.sign({ _id: user._id.toString() }, process.env.JWT_SECRET || 'trading-platform-secret');
        
        res.send({ user, token, isAdmin: user.isAdmin });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Get user profile
app.get('/api/user/profile', authenticate, async (req, res) => {
    res.send(req.user);
});

// Deposit request
app.post('/api/deposit', authenticate, async (req, res) => {
    try {
        const { amount, currency } = req.body;
        const settings = await AdminSettings.findOne();
        
        const transaction = {
            type: 'deposit',
            amount,
            currency,
            address: settings[`${currency.toLowerCase()}Address`],
            status: 'pending',
            date: new Date()
        };
        
        req.user.transactions.push(transaction);
        await req.user.save();
        
        res.send({ 
            message: 'Deposit request created', 
            address: transaction.address,
            transaction 
        });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Admin: Approve deposit
app.post('/api/admin/approve-deposit', authenticate, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).send({ error: 'Access denied' });
        }
        
        const { userId, transactionId } = req.body;
        const user = await User.findById(userId);
        const transaction = user.transactions.id(transactionId);
        
        if (transaction) {
            transaction.status = 'completed';
            user.balance += transaction.amount;
            
            // Start automated profit accumulation
            startProfitAccumulation(user);
            
            await user.save();
            
            // Update admin stats
            await AdminSettings.updateOne({}, { 
                $inc: { 
                    totalDeposits: transaction.amount,
                    adminBalance: -transaction.amount
                } 
            });
            
            res.send({ message: 'Deposit approved successfully' });
        }
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Withdraw request
app.post('/api/withdraw', authenticate, async (req, res) => {
    try {
        const { amount, currency, address } = req.body;
        
        if (req.user.balance < amount) {
            return res.status(400).send({ error: 'Insufficient balance' });
        }
        
        const transaction = {
            type: 'withdraw',
            amount,
            currency,
            address,
            status: 'pending',
            date: new Date()
        };
        
        req.user.transactions.push(transaction);
        req.user.balance -= amount;
        await req.user.save();
        
        res.send({ message: 'Withdrawal request submitted', transaction });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Admin: Approve withdrawal
app.post('/api/admin/approve-withdrawal', authenticate, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).send({ error: 'Access denied' });
        }
        
        const { userId, transactionId } = req.body;
        const user = await User.findById(userId);
        const transaction = user.transactions.id(transactionId);
        
        if (transaction) {
            transaction.status = 'completed';
            await user.save();
            
            // Update admin stats
            await AdminSettings.updateOne({}, { 
                $inc: { totalWithdrawals: transaction.amount } 
            });
            
            res.send({ message: 'Withdrawal approved successfully' });
        }
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Admin: Get all users
app.get('/api/admin/users', authenticate, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).send({ error: 'Access denied' });
        }
        
        const users = await User.find({ isAdmin: false });
        res.send(users);
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Admin: Update user balance
app.post('/api/admin/update-balance', authenticate, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).send({ error: 'Access denied' });
        }
        
        const { userId, amount, type } = req.body;
        const user = await User.findById(userId);
        
        if (type === 'add') {
            user.balance += amount;
            await AdminSettings.updateOne({}, { $inc: { adminBalance: -amount } });
        } else if (type === 'freeze') {
            user.frozenBalance += amount;
            user.balance -= amount;
        } else if (type === 'unfreeze') {
            user.balance += amount;
            user.frozenBalance -= amount;
        }
        
        await user.save();
        res.send({ message: 'Balance updated successfully' });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Admin: Update crypto addresses
app.post('/api/admin/update-addresses', authenticate, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).send({ error: 'Access denied' });
        }
        
        const settings = await AdminSettings.findOne();
        Object.assign(settings, req.body);
        await settings.save();
        
        res.send({ message: 'Addresses updated successfully' });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Get crypto addresses
app.get('/api/crypto-addresses', async (req, res) => {
    try {
        const settings = await AdminSettings.findOne();
        res.send(settings);
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Place trade
app.post('/api/trade', authenticate, async (req, res) => {
    try {
        const { asset, type, amount } = req.body;
        
        if (req.user.balance < amount) {
            return res.status(400).send({ error: 'Insufficient balance' });
        }
        
        // Simulate trade (always profitable in this platform)
        const entryPrice = getRandomPrice(asset);
        const exitPrice = entryPrice * (1 + (Math.random() * 0.15 + 0.05)); // 5-20% profit
        const profit = amount * 0.1; // 10% guaranteed profit
        
        const trade = new Trade({
            userId: req.user._id,
            asset,
            type,
            amount,
            entryPrice,
            exitPrice,
            profit,
            status: 'won',
            timestamp: new Date()
        });
        
        await trade.save();
        
        // Update user balance and stats
        req.user.balance -= amount;
        req.user.balance += amount + profit;
        req.user.totalProfit += profit;
        req.user.trades += 1;
        req.user.wins += 1;
        await req.user.save();
        
        // Update admin stats
        await AdminSettings.updateOne({}, { 
            $inc: { systemProfit: profit * 0.1 } // Platform takes 10% of profit
        });
        
        res.send({ 
            message: 'Trade executed successfully!', 
            trade,
            profit 
        });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Get market data
app.get('/api/market-data', async (req, res) => {
    const data = {
        btc: { price: getRandomPrice('BTC'), change: (Math.random() - 0.5) * 5 },
        eth: { price: getRandomPrice('ETH'), change: (Math.random() - 0.5) * 5 },
        sol: { price: getRandomPrice('SOL'), change: (Math.random() - 0.5) * 5 },
        forex: {
            eurusd: { price: 1.08 + Math.random() * 0.02, change: (Math.random() - 0.5) * 0.5 },
            gbpusd: { price: 1.26 + Math.random() * 0.02, change: (Math.random() - 0.5) * 0.5 },
            usdjpy: { price: 148 + Math.random() * 2, change: (Math.random() - 0.5) * 0.5 }
        }
    };
    res.send(data);
});

// AI Chat endpoint
app.post('/api/chat', authenticate, async (req, res) => {
    try {
        const { message } = req.body;
        
        // AI responses based on keywords
        let response = '';
        
        if (message.toLowerCase().includes('deposit') || message.toLowerCase().includes('address')) {
            const settings = await AdminSettings.findOne();
            response = `For deposits, please use these addresses:\nBTC: ${settings.btcAddress}\nETH: ${settings.ethAddress}\nSOL: ${settings.solAddress}\nUSDT (ERC20): ${settings.usdtEthAddress}\nUSDT (SOL): ${settings.usdtSolAddress}`;
        } else if (message.toLowerCase().includes('trade') || message.toLowerCase().includes('buy')) {
            response = 'Based on current market analysis, I recommend buying BTC and ETH. Both are showing strong bullish signals with expected 15-25% gains in the next 24 hours.';
        } else if (message.toLowerCase().includes('withdraw')) {
            response = 'Withdrawals are processed within 1-2 hours after approval. Minimum withdrawal is $50.';
        } else if (message.toLowerCase().includes('profit') || message.toLowerCase().includes('earn')) {
            response = 'Our AI trading system guarantees 8-20% daily profits. Start with $50 minimum deposit to begin earning.';
        } else {
            response = 'Thank you for your message. Our support team will review your query and respond shortly. For urgent issues, email stevenlogan362@gmail.com';
        }
        
        // Save message to user
        req.user.messages.push({
            from: 'user',
            message,
            date: new Date(),
            read: true
        });
        
        req.user.messages.push({
            from: 'ai',
            message: response,
            date: new Date(),
            read: false
        });
        
        await req.user.save();
        
        res.send({ response });
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Admin: Get all messages
app.get('/api/admin/messages', authenticate, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).send({ error: 'Access denied' });
        }
        
        const users = await User.find({ 'messages.0': { $exists: true } });
        const allMessages = [];
        
        users.forEach(user => {
            user.messages.forEach(msg => {
                if (msg.from === 'user') {
                    allMessages.push({
                        userId: user._id,
                        username: user.username,
                        message: msg.message,
                        date: msg.date
                    });
                }
            });
        });
        
        res.send(allMessages);
    } catch (error) {
        res.status(400).send({ error: error.message });
    }
});

// Helper function to start profit accumulation
function startProfitAccumulation(user) {
    if (user.balance > 0 && !user.accumulationInterval) {
        user.accumulationInterval = setInterval(async () => {
            const profit = user.balance * 0.0001; // 0.01% per interval
            user.balance += profit;
            user.totalProfit += profit;
            await user.save();
        }, 60000); // Every minute
    }
}

// Helper function for random prices
function getRandomPrice(asset) {
    const prices = {
        BTC: 60000 + Math.random() * 5000,
        ETH: 3000 + Math.random() * 500,
        SOL: 100 + Math.random() * 50
    };
    return prices[asset] || 100;
}

// Initialize and start server
initializeAdmin().then(() => {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
});
