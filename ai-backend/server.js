const express = require('express');
const cors = require('cors');
const https = require('https');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'database.json');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadData() {
    try {
        if (fs.existsSync(DATA_FILE)) {
            const data = fs.readFileSync(DATA_FILE, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.error('加载数据失败:', error);
    }
    return null;
}

function saveData(data) {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error('保存数据失败:', error);
    }
}

let db = loadData();
if (!db) {
    db = {
        users: [
            { id: 1, username: 'nova', password: '666', email: 'nova@example.com' }
        ],
        healthData: [],
        assessments: [],
        suggestions: [],
        chatHistory: []
    };
    saveData(db);
}

let users = db.users;
let healthData = db.healthData;
let assessments = db.assessments;
let suggestions = db.suggestions;
let chatHistory = db.chatHistory;

function autoSave() {
    saveData({
        users,
        healthData,
        assessments,
        suggestions,
        chatHistory
    });
}

const AI_CONFIG = {
    deepseek: {
        apiKey: process.env.DEEPSEEK_API_KEY || 'your-deepseek-api-key',
        baseUrl: 'https://api.deepseek.com/v1/chat/completions',
        model: 'deepseek-chat'
    },
    doubao: {
        apiKey: process.env.DOUBAO_API_KEY || 'your-doubao-api-key',
        secretKey: process.env.DOUBAO_SECRET_KEY || 'your-doubao-secret-key',
        baseUrl: 'https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions',
        model: 'EB-turbo'
    }
};

let currentAIService = 'deepseek';

function calculateBMI(weight, height) {
    const heightInMeters = height / 100;
    return weight / (heightInMeters * heightInMeters);
}

function getBMILevel(bmi) {
    if (bmi < 18.5) return { level: 'underweight', text: '偏轻' };
    if (bmi < 24) return { level: 'normal', text: '正常' };
    if (bmi < 28) return { level: 'overweight', text: '超重' };
    return { level: 'obese', text: '肥胖' };
}

function getBPLevel(systolic, diastolic) {
    if (systolic < 120 && diastolic < 80) return { level: 'normal', text: '正常' };
    if (systolic < 130 && diastolic < 80) return { level: 'elevated', text: '偏高' };
    if (systolic < 140 || diastolic < 90) return { level: 'hypertension1', text: '高血压1级' };
    if (systolic < 180 || diastolic < 120) return { level: 'hypertension2', text: '高血压2级' };
    return { level: 'hypertension3', text: '高血压3级' };
}

function getGlucoseLevel(fastingGlucose) {
    if (fastingGlucose < 6.1) return { level: 'normal', text: '正常' };
    if (fastingGlucose < 7.0) return { level: 'prediabetes', text: '糖尿病前期' };
    return { level: 'diabetes', text: '糖尿病' };
}

function calculateOverallRisk(bmiLevel, bpLevel, glucoseLevel, exercise, smoking, drinking) {
    let riskScore = 0;
    if (bmiLevel === 'overweight') riskScore += 1;
    if (bmiLevel === 'obese') riskScore += 2;
    if (bpLevel !== 'normal') riskScore += 2;
    if (glucoseLevel !== 'normal') riskScore += 2;
    if (exercise === 'never') riskScore += 1;
    if (smoking === 'yes') riskScore += 1;
    if (drinking === 'often') riskScore += 1;

    if (riskScore >= 6) return { level: 'high', text: '高风险' };
    if (riskScore >= 3) return { level: 'medium', text: '中等风险' };
    return { level: 'low', text: '低风险' };
}

function generateHealthSummary(assessment, healthData) {
    return `用户健康数据（记录时间：${new Date(assessment.createdAt).toLocaleString('zh-CN')}）：
- 基本信息：年龄${healthData.age}岁，${healthData.gender === 'male' ? '男性' : '女性'}，身高${healthData.height}cm，体重${healthData.weight}kg
- 健康指标：BMI${assessment.bmi}(${assessment.bmiText})，血压${healthData.systolicBp}/${healthData.diastolicBp}mmHg(${assessment.bpText})，空腹血糖${healthData.fastingGlucose}mmol/L(${assessment.glucoseText})
- 生活习惯：每日睡眠${healthData.sleepHours}小时，运动频率${healthData.exerciseFrequency === 'never' ? '从不' : healthData.exerciseFrequency === 'rarely' ? '偶尔' : healthData.exerciseFrequency === 'occasionally' ? '有时' : '经常'}，${healthData.smoking === 'yes' ? '吸烟' : '不吸烟'}，${healthData.drinking === 'no' ? '不饮酒' : healthData.drinking === 'occasionally' ? '偶尔饮酒' : '经常饮酒'}
- 综合风险：${assessment.riskText}`;
}

async function callDeepSeekAPI(messages) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            console.error('DeepSeek API调用超时');
            req.destroy();
            reject(new Error('API调用超时'));
        }, 30000);

        const payload = {
            model: AI_CONFIG.deepseek.model,
            messages: messages,
            stream: true
        };

        const options = {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${AI_CONFIG.deepseek.apiKey}`
            },
            timeout: 30000
        };

        const req = https.request(AI_CONFIG.deepseek.baseUrl, options, (res) => {
            clearTimeout(timeout);

            if (res.statusCode !== 200) {
                let errorData = '';
                res.on('data', (chunk) => errorData += chunk);
                res.on('end', () => {
                    console.error(`DeepSeek API返回错误状态码: ${res.statusCode}, 响应: ${errorData}`);
                    reject(new Error(`API返回错误: ${res.statusCode}`));
                });
                return;
            }

            let fullResponse = '';
            res.on('data', (chunk) => {
                const lines = chunk.toString().split('\n');
                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        try {
                            const data = JSON.parse(line.substring(6));
                            if (data.choices && data.choices[0].delta.content) {
                                fullResponse += data.choices[0].delta.content;
                            }
                            if (data.choices && data.choices[0].finish_reason === 'stop') {
                                resolve(fullResponse);
                            }
                        } catch (e) {
                            console.error('DeepSeek API响应解析错误:', e.message);
                        }
                    }
                }
            });
            res.on('end', () => {
                if (fullResponse) {
                    resolve(fullResponse);
                } else {
                    reject(new Error('API返回空响应'));
                }
            });
            res.on('error', (err) => {
                clearTimeout(timeout);
                console.error('DeepSeek API响应错误:', err.message);
                reject(err);
            });
        });

        req.on('error', (err) => {
            clearTimeout(timeout);
            console.error('DeepSeek API请求错误:', err.message);
            reject(err);
        });

        req.write(JSON.stringify(payload));
        req.end();
    });
}

async function callDoubaoAPI(messages) {
    return new Promise((resolve, reject) => {
        const payload = {
            model: AI_CONFIG.doubao.model,
            messages: messages
        };

        const url = `${AI_CONFIG.doubao.baseUrl}?access_token=${AI_CONFIG.doubao.apiKey}`;
        const options = {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            }
        };

        const req = https.request(url, options, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                try {
                    const result = JSON.parse(data);
                    if (result.result) {
                        resolve(result.result);
                    } else {
                        reject(new Error('豆包API返回格式错误'));
                    }
                } catch (e) {
                    reject(e);
                }
            });
            res.on('error', reject);
        });

        req.write(JSON.stringify(payload));
        req.end();
    });
}

async function generateAIAdvice(assessment, data) {
    const healthSummary = generateHealthSummary(assessment, data);

    const prompt = `
作为一名专业的健康顾问，请基于以下用户健康数据，生成一份详细的个性化健康建议报告。

${healthSummary}

请从以下几个方面提供专业建议：
1. 饮食建议
2. 运动建议
3. 睡眠建议
4. 日常护理建议

请用中文回复，语言专业但通俗易懂，建议要具体可行。
  `.trim();

    try {
        const messages = [
            { role: 'system', content: '你是一名专业的健康管理顾问，擅长根据用户的健康数据提供个性化的健康建议。' },
            { role: 'user', content: prompt }
        ];

        let result;
        if (currentAIService === 'deepseek' && AI_CONFIG.deepseek.apiKey !== 'your-deepseek-api-key') {
            result = await callDeepSeekAPI(messages);
        } else if (currentAIService === 'doubao' && AI_CONFIG.doubao.apiKey !== 'your-doubao-api-key') {
            result = await callDoubaoAPI(messages);
        } else {
            result = generateMockAdvice(assessment, data);
        }

        return result;
    } catch (error) {
        console.error('AI API调用失败:', error.message);
        return generateMockAdvice(assessment, data);
    }
}

function generateMockAdvice(assessment, healthData) {
    const advices = [];

    if (assessment.bmiLevel === 'overweight') {
        advices.push({
            type: 'diet',
            title: '饮食建议',
            content: `您的BMI指数为${assessment.bmi}，属于超重范围。建议：
1. 每日热量摄入控制在1800-2000卡路里
2. 增加蔬菜和水果摄入，占每日饮食的50%
3. 减少油炸食品、甜点和含糖饮料
4. 选择优质蛋白质：鱼、鸡胸肉、豆制品
5. 主食替换为全谷物：糙米、燕麦、全麦面包`
        });
    }

    if (assessment.bmiLevel === 'obese') {
        advices.push({
            type: 'diet',
            title: '饮食建议（重要）',
            content: `您的BMI指数为${assessment.bmi}，属于肥胖范围。建议：
1. 每日热量摄入控制在1500-1800卡路里
2. 严格控制碳水化合物摄入
3. 增加蛋白质占比，每餐保证有优质蛋白质
4. 多吃绿叶蔬菜，增加饱腹感
5. 建议咨询营养师制定个性化饮食方案`
        });
    }

    if (assessment.bpLevel !== 'normal') {
        advices.push({
            type: 'blood_pressure',
            title: '血压管理',
            content: `您的血压${assessment.bpText}。建议：
1. 每日盐摄入控制在6克以下
2. 减少腌制食品和加工肉类
3. 增加钾摄入：香蕉、橙子、菠菜
4. 保持规律运动，每周至少150分钟
5. 避免情绪激动，保持心态平和
6. 定期监测血压，必要时就医`
        });
    }

    if (assessment.glucoseLevel !== 'normal') {
        advices.push({
            type: 'glucose',
            title: '血糖管理',
            content: `您的血糖${assessment.glucoseText}。建议：
1. 控制碳水化合物摄入，每餐主食不超过1拳
2. 选择低升糖指数食物
3. 增加膳食纤维摄入
4. 餐后半小时进行适度运动
5. 定期监测血糖变化
6. 建议进行糖化血红蛋白检测`
        });
    }

    if (healthData.exerciseFrequency === 'never' || healthData.exerciseFrequency === 'rarely') {
        advices.push({
            type: 'exercise',
            title: '运动建议',
            content: `您的运动量不足。建议：
1. 从轻度运动开始，如快走、太极
2. 每周至少150分钟中等强度有氧运动
3. 每周2-3次力量训练
4. 循序渐进，避免运动损伤
5. 找到自己喜欢的运动方式，更容易坚持`
        });
    }

    if (healthData.sleepHours < 7) {
        advices.push({
            type: 'sleep',
            title: '睡眠建议',
            content: `您的睡眠时间不足。建议：
1. 建立规律作息，每天同一时间入睡和起床
2. 睡前1小时停止使用电子设备
3. 创造良好的睡眠环境：黑暗、安静、凉爽
4. 睡前避免剧烈运动和刺激性活动
5. 避免睡前摄入咖啡因和酒精`
        });
    }

    if (healthData.smoking === 'yes') {
        advices.push({
            type: 'smoking',
            title: '戒烟建议',
            content: `吸烟对健康危害极大。建议：
1. 制定戒烟计划，设定戒烟日期
2. 寻求家人和朋友的支持
3. 使用尼古丁替代疗法
4. 避开吸烟场合和触发吸烟的情境
5. 如有需要，咨询戒烟门诊`
        });
    }

    return advices;
}

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        message: 'AI健康服务运行中',
        features: ['健康评估', 'AI建议生成', '智能对话', '支持DeepSeek/豆包API', '历史数据持久化'],
        currentAIService: currentAIService,
        hasAPIKey: AI_CONFIG.deepseek.apiKey !== 'your-deepseek-api-key' || AI_CONFIG.doubao.apiKey !== 'your-doubao-api-key'
    });
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const user = users.find(u => u.username === username && u.password === password);

    if (user) {
        res.json({
            success: true,
            user: { id: user.id, username: user.username, email: user.email },
            token: `simple_token_${user.id}_${Date.now()}`
        });
    } else {
        res.status(401).json({ success: false, error: '用户名或密码错误' });
    }
});

app.get('/api/health-data/:userId', (req, res) => {
    const data = healthData.filter(h => h.userId === parseInt(req.params.userId));
    res.json({ healthData: data });
});

app.post('/api/health-data', (req, res) => {
    const { userId, height, weight, age, gender, systolicBp, diastolicBp, fastingGlucose, sleepHours, exerciseFrequency, smoking, drinking } = req.body;

    const newData = {
        id: healthData.length + 1,
        userId,
        height: parseFloat(height),
        weight: parseFloat(weight),
        age: parseInt(age),
        gender,
        systolicBp: parseFloat(systolicBp),
        diastolicBp: parseFloat(diastolicBp),
        fastingGlucose: parseFloat(fastingGlucose),
        sleepHours: parseFloat(sleepHours),
        exerciseFrequency,
        smoking,
        drinking,
        createdAt: new Date().toISOString()
    };

    healthData.push(newData);
    autoSave();

    res.json({ success: true, healthData: newData });
});

app.get('/api/assessments/:userId', (req, res) => {
    const userAssessments = assessments.filter(a => a.userId === parseInt(req.params.userId));
    res.json({ assessments: userAssessments });
});

app.post('/api/assess', (req, res) => {
    const { userId, healthDataId } = req.body;
    const data = healthData.find(h => h.id === healthDataId && h.userId === userId);

    if (!data) {
        return res.status(404).json({ success: false, error: '健康数据不存在' });
    }

    const bmi = calculateBMI(data.weight, data.height);
    const bmiResult = getBMILevel(bmi);
    const bpResult = getBPLevel(data.systolicBp, data.diastolicBp);
    const glucoseResult = getGlucoseLevel(data.fastingGlucose);
    const riskResult = calculateOverallRisk(
        bmiResult.level, bpResult.level, glucoseResult.level,
        data.exerciseFrequency, data.smoking, data.drinking
    );

    const abnormalIndicators = [];
    if (bmiResult.level !== 'normal') abnormalIndicators.push(`BMI${bmiResult.text}`);
    if (bpResult.level !== 'normal') abnormalIndicators.push(`血压${bpResult.text}`);
    if (glucoseResult.level !== 'normal') abnormalIndicators.push(`血糖${glucoseResult.text}`);
    if (data.exerciseFrequency === 'never') abnormalIndicators.push('缺乏运动');
    if (data.sleepHours < 7) abnormalIndicators.push('睡眠不足');

    const coreProblems = abnormalIndicators.length > 0
        ? `检测到以下健康问题：${abnormalIndicators.join('、')}，请注意改善生活方式`
        : '各项指标基本正常，请保持健康生活方式';

    const assessment = {
        id: assessments.length + 1,
        userId,
        healthDataId,
        bmi: parseFloat(bmi.toFixed(1)),
        bmiLevel: bmiResult.level,
        bmiText: bmiResult.text,
        bpLevel: bpResult.level,
        bpText: bpResult.text,
        glucoseLevel: glucoseResult.level,
        glucoseText: glucoseResult.text,
        overallRisk: riskResult.level,
        riskText: riskResult.text,
        abnormalIndicators,
        coreProblems,
        createdAt: new Date().toISOString()
    };

    assessments.push(assessment);
    autoSave();
    res.json({ success: true, assessment });
});

app.get('/api/suggestions/:userId', (req, res) => {
    const userSuggestions = suggestions.filter(s => s.userId === parseInt(req.params.userId));
    res.json({ suggestions: userSuggestions });
});

app.post('/api/generate-suggestions', async (req, res) => {
    const { userId, assessmentId } = req.body;
    const assessment = assessments.find(a => a.id === assessmentId && a.userId === userId);
    const data = healthData.find(h => h.id === assessment.healthDataId && h.userId === userId);

    if (!assessment || !data) {
        return res.status(404).json({ success: false, error: '评估结果或健康数据不存在' });
    }

    const aiAdvices = await generateAIAdvice(assessment, data);

    let structuredAdvices = [];
    if (Array.isArray(aiAdvices)) {
        structuredAdvices = aiAdvices;
    } else {
        structuredAdvices = [
            { type: 'diet', title: '饮食建议', content: aiAdvices },
            { type: 'exercise', title: '运动建议', content: '建议每周进行至少150分钟中等强度有氧运动，如快走、游泳、骑车等。' },
            { type: 'sleep', title: '睡眠建议', content: '保持规律作息，每晚睡眠7-8小时。睡前避免使用电子设备。' },
            { type: 'care', title: '日常护理', content: '定期监测健康指标，如有异常及时就医。' }
        ];
    }

    const suggestion = {
        id: suggestions.length + 1,
        userId,
        assessmentId,
        dietSuggestion: structuredAdvices.find(a => a.type === 'diet')?.content || '建议均衡饮食',
        exerciseSuggestion: structuredAdvices.find(a => a.type === 'exercise')?.content || '建议适度运动',
        sleepSuggestion: structuredAdvices.find(a => a.type === 'sleep')?.content || '保持充足睡眠',
        careSuggestion: structuredAdvices.find(a => a.type === 'care' || a.type === 'blood_pressure')?.content || '定期体检',
        referenceSources: ['中国居民膳食指南2022', '高血压防治指南2023', '糖尿病防治指南第四版'],
        aiAdvices: structuredAdvices,
        createdAt: new Date().toISOString()
    };

    suggestions.push(suggestion);
    autoSave();
    res.json({ success: true, suggestion });
});

app.post('/api/ai/chat', (req, res) => {
    const { userId, message } = req.body;

    chatHistory.push({
        id: chatHistory.length + 1,
        userId,
        role: 'user',
        content: message,
        createdAt: new Date().toISOString()
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');

    const userAssessments = assessments.filter(a => a.userId === userId);
    const userHealthData = healthData.filter(h => h.userId === userId);
    const userChatHistory = chatHistory.filter(c => c.userId === userId);

    let healthContext = '暂无健康数据';
    if (userAssessments.length > 0 && userHealthData.length > 0) {
        const latestAssessment = userAssessments[userAssessments.length - 1];
        const latestHealthData = userHealthData.find(h => h.id === latestAssessment.healthDataId) || userHealthData[userHealthData.length - 1];
        healthContext = generateHealthSummary(latestAssessment, latestHealthData);
    }

    const historyContext = userChatHistory.length > 0
        ? `\n\n历史对话记录（共${userChatHistory.length}条）：\n` + userChatHistory.slice(-6).map(c =>
            `${c.role === 'user' ? '用户' : 'AI'}（${new Date(c.createdAt).toLocaleString('zh-CN')}）：${c.content}`
        ).join('\n')
        : '';

    const systemPrompt = `你是一名专业的健康管理AI助手。请根据用户的问题、历史对话和健康数据提供专业的健康建议。

用户健康数据：
${healthContext}
${historyContext}

请用中文回复，语言专业但通俗易懂。如果有历史对话，请结合上下文给出更精准的建议。`;

    const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: message }
    ];

    let aiResponse = '';
    let index = 0;

    async function generateResponse() {
        let response;
        try {
            if (currentAIService === 'deepseek' && AI_CONFIG.deepseek.apiKey !== 'your-deepseek-api-key') {
                response = await callDeepSeekAPI(messages);
            } else if (currentAIService === 'doubao' && AI_CONFIG.doubao.apiKey !== 'your-doubao-api-key') {
                response = await callDoubaoAPI(messages);
            } else {
                response = generateChatResponse(message, userAssessments[userAssessments.length - 1], userHealthData[userHealthData.length - 1]);
            }
        } catch (error) {
            console.error('AI API调用失败:', error.message);
            response = generateChatResponse(message, userAssessments[userAssessments.length - 1], userHealthData[userHealthData.length - 1]);
        }

        aiResponse = response;

        const sendChunk = () => {
            if (index < aiResponse.length) {
                const chunk = aiResponse.substring(index, index + 15);
                res.write(`data: ${JSON.stringify({ content: chunk, done: false })}\n\n`);
                index += 15;
                setTimeout(sendChunk, 50);
            } else {
                res.write(`data: ${JSON.stringify({ content: '', done: true })}\n\n`);
                res.end();

                chatHistory.push({
                    id: chatHistory.length + 1,
                    userId,
                    role: 'assistant',
                    content: aiResponse,
                    createdAt: new Date().toISOString()
                });
                autoSave();
            }
        };

        sendChunk();
    }

    generateResponse();
});

function generateChatResponse(message, assessment, healthData) {
    const lowerMessage = message.toLowerCase();

    if (lowerMessage.includes('血压') || lowerMessage.includes('高血压')) {
        if (assessment?.bpLevel !== 'normal') {
            return `根据您的健康数据，您的血压${assessment.bpText}。

建议：
1. 减少盐分摄入，每日控制在6克以下
2. 多吃富含钾的食物，如香蕉、橙子、菠菜
3. 保持规律运动，每周至少150分钟中等强度运动
4. 避免情绪激动和过度劳累
5. 定期监测血压，必要时咨询医生

您的收缩压${healthData?.systolicBp}mmHg，舒张压${healthData?.diastolicBp}mmHg，属于${assessment.bpText}范围。`;
        }
        return '您的血压目前处于正常范围。请继续保持健康的生活方式，定期监测血压变化。';
    }

    if (lowerMessage.includes('血糖') || lowerMessage.includes('糖尿病')) {
        if (assessment?.glucoseLevel !== 'normal') {
            return `您的空腹血糖${assessment.glucoseText}。

建议：
1. 控制碳水化合物摄入，每餐主食不超过1拳大小
2. 选择低升糖指数的食物，如粗粮、绿叶蔬菜
3. 餐后半小时进行适度运动
4. 定期监测血糖变化
5. 建议进行糖化血红蛋白检测

您的空腹血糖为${healthData?.fastingGlucose}mmol/L，属于${assessment.glucoseText}范围。`;
        }
        return '您的血糖目前处于正常范围。请继续保持均衡饮食和适量运动的健康习惯。';
    }

    if (lowerMessage.includes('体重') || lowerMessage.includes('BMI') || lowerMessage.includes('减肥')) {
        if (assessment?.bmiLevel !== 'normal') {
            return `您的BMI指数为${assessment.bmi}，属于${assessment.bmiText}范围。

建议：
1. 控制每日热量摄入
2. 增加蔬菜水果摄入，减少高热量食物
3. 坚持规律运动，每周至少150分钟
4. 保持充足睡眠，避免熬夜
5. 必要时咨询营养师制定个性化方案

您的身高${healthData?.height}cm，体重${healthData?.weight}kg。`;
        }
        return '您的BMI指数目前处于正常范围。请继续保持健康的生活方式。';
    }

    if (lowerMessage.includes('睡眠')) {
        return `您的睡眠时间为${healthData?.sleepHours || 7}小时。

建议：
1. 建立规律作息，每天同一时间入睡和起床
2. 睡前1小时停止使用电子设备
3. 创造良好的睡眠环境
4. 避免睡前摄入咖啡因和酒精
5. 白天适当运动，睡前避免剧烈运动`;
    }

    if (lowerMessage.includes('运动')) {
        return `您的运动频率为${healthData?.exerciseFrequency === 'never' ? '从不' : healthData?.exerciseFrequency === 'rarely' ? '偶尔' : healthData?.exerciseFrequency === 'occasionally' ? '有时' : '经常'}。

建议：
1. 从轻度运动开始，如快走、太极
2. 每周至少150分钟中等强度有氧运动
3. 每周2-3次力量训练
4. 循序渐进，避免运动损伤
5. 选择自己喜欢的运动方式，更容易坚持`;
    }

    if (lowerMessage.includes('建议') || lowerMessage.includes('怎么办')) {
        if (assessment && healthData) {
            return `根据您的健康数据，我为您提供以下综合建议：

1. 饮食方面：${assessment.bmiLevel !== 'normal' ? '建议控制饮食，减少高热量食物摄入' : '保持均衡饮食，多吃蔬菜水果'}
2. 运动方面：${healthData.exerciseFrequency === 'never' ? '建议开始适量运动' : '继续保持规律运动习惯'}
3. 睡眠方面：${healthData.sleepHours < 7 ? '建议保证每晚7-8小时睡眠' : '睡眠习惯良好，继续保持'}
4. 日常护理：${assessment.bpLevel !== 'normal' || assessment.glucoseLevel !== 'normal' ? '定期监测相关指标，必要时就医' : '定期体检，保持健康生活方式'}

请告诉我您更关注哪个方面，我可以提供更详细的建议。`;
        }
    }

    return `您好！我是您的AI健康助手。

我可以帮您解答以下健康问题：
- 血压管理和控制
- 血糖控制和糖尿病预防
- 体重管理和减肥建议
- 运动计划和锻炼指导
- 饮食指导和营养建议
- 睡眠改善方法

请告诉我您想了解的具体健康问题，我会根据您的健康数据提供个性化建议。`;
}

app.get('/api/ai/status', (req, res) => {
    res.json({
        currentService: currentAIService,
        hasDeepSeekKey: AI_CONFIG.deepseek.apiKey !== 'your-deepseek-api-key',
        hasDoubaoKey: AI_CONFIG.doubao.apiKey !== 'your-doubao-api-key'
    });
});

app.post('/api/ai/set-service', (req, res) => {
    const { service, apiKey, secretKey } = req.body;

    if (service === 'deepseek' && apiKey) {
        AI_CONFIG.deepseek.apiKey = apiKey;
        currentAIService = 'deepseek';
        autoSave();
        res.json({ success: true, message: '已切换到DeepSeek AI' });
    } else if (service === 'doubao' && apiKey) {
        AI_CONFIG.doubao.apiKey = apiKey;
        AI_CONFIG.doubao.secretKey = secretKey || '';
        currentAIService = 'doubao';
        autoSave();
        res.json({ success: true, message: '已切换到豆包AI' });
    } else {
        res.status(400).json({ success: false, error: '参数错误' });
    }
});

app.get('/api/chat-history/:userId', (req, res) => {
    const userId = parseInt(req.params.userId);
    const history = chatHistory.filter(c => c.userId === userId);
    res.json({ success: true, chatHistory: history });
});

app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`🤖 AI健康助手后端服务运行中`);
    console.log(`========================================`);
    console.log(`📍 地址: http://localhost:${PORT}`);
    console.log(`📋 API文档:`);
    console.log(`   GET  /api/health`);
    console.log(`   GET  /api/ai/status`);
    console.log(`   POST /api/login`);
    console.log(`   POST /api/health-data`);
    console.log(`   POST /api/assess`);
    console.log(`   POST /api/generate-suggestions`);
    console.log(`   POST /api/ai/chat (SSE流式)`);
    console.log(`   POST /api/ai/set-service`);
    console.log(`   GET  /api/chat-history/:userId`);
    console.log(`   GET  /api/health-data/:userId`);
    console.log(`   GET  /api/assessments/:userId`);
    console.log(`   GET  /api/suggestions/:userId`);
    console.log(`========================================`);
    console.log(`👤 测试账号: nova / 666`);
    console.log(`🤖 当前AI服务: ${currentAIService}`);
    console.log(`💾 数据持久化: 已启用`);
    console.log(`📁 数据文件: ${DATA_FILE}`);
    console.log(`========================================\n`);
});