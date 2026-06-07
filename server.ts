import express from 'express';
import multer from 'multer';
// @ts-ignore
import pdfParse from 'pdf-parse';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// In-memory store for documents (development concept)
const documentStore = new Map<string, string>();

// Configure Multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
});

// TASK DEFINITIONS (The 14 Academic Tasks)
const TASKS: Record<string, string> = {
  '1': "1- التحليل الشامل للكتاب: قم بتحديد عنوان الكتاب والمؤلف والتخصص (إن أمكن استنتاجه)، حلل فصول الكتاب ومحتواه، استخرج الأفكار الرئيسية والفرعية، وحدد أهم النقاط التي يركز عليها المؤلف.",
  '2': "2- الملخص الشامل: قم بإنشاء ملخص كامل لكل فصل على حدة إن تم ذكرها، وإنشاء ملخص نهائي للكتاب بالكامل. حافظ على جميع المعلومات المهمة ولا تحذف أي نقاط قد تؤثر في الامتحانات. استخدم لغة بسيطة وسهلة للحفظ وأسلوباً أكاديمياً.",
  '3': "3- المصطلحات والتعريفات: استخرج جميع المصطلحات المهمة من النص. اشرح كل مصطلح بطريقة أكاديمية مبسطة. أعد قائمة منظمة للمراجعة السريعة قبل الامتحان.",
  '4': "4- الأسئلة المقالية المتوقعة: قم بإنشاء أكبر عدد ممكن من الأسئلة المقالية المتوقعة من هذا النص. رتبها حسب الأهمية واحتمالية ورودها في الامتحان، وقدم إجابات نموذجية كاملة لكل سؤال.",
  '5': "5- أسئلة الاختيار من متعدد (MCQ): قم بإنشاء عدد كبير من أسئلة الاختيار من متعدد بناءً على النص. وفر 4 اختيارات لكل سؤال، وحدد الإجابة الصحيحة بوضوح مع شرح وتبرير سبب صحتها.",
  '6': "6- أسئلة الصح والخطأ: قم بإنشاء أسئلة متنوعة تغطي جميع أجزاء المنهج أو النص. وفر توضيحاً مفصلاً لسبب إجابة كل عبارة بالصح أو الخطأ.",
  '7': "7- أسئلة أكمل وفراغات: قم بإنشاء أسئلة حفظ ومراجعة تعتمد على إكمال الفراغات. قدم الإجابات النموذجية في نهاية القسم للتأكد من حفظ الطالب.",
  '8': "8- الخرائط الذهنية: قم بإنشاء خرائط ذهنية 'نصية' (Text-based mind maps مثل القوائم المتفرعة) لكل فصل وللنص بالكامل. اربط المفاهيم والعناصر ببعضها بطريقة الشجرة المنظمة.",
  '9': "9- بنك أسئلة شامل: قم بإنشاء بنك أسئلة يطابق المنهج. صنف الأسئلة بوضوح حسب مستوى الصعوبة: أسئلة سهلة، أسئلة متوسطة، وأسئلة صعبة جداً لتمييز الطلاب.",
  '10': "10- الامتحانات التجريبية: قم بإنشاء امتحان كامل يحاكي امتحان نهاية العام. حدد زمن افتراضي، وتوزيع مقترح للدرجات، مع إرفاق نموذج إجابة رسمي ومتكامل في النهاية.",
  '11': "11- خطة المذاكرة: بافتراض أن النص يمثل منهجاً دراسياً، قم بإعداد خطة دراسة مقترحة تقسيم المنهج على الأيام، ما يجب مراجعته يومياً، مع اقتراح أوقات ذهبية للمراجعة النهائية.",
  '12': "12- تقييم مستوى الطالب: اطرح مجموعة من الأسئلة التشخيصية الشاملة ثم وفر شبكة تقييم لكي يستطيع الطالب تقييم مستوى فهمه كنسبة مئوية ومعرفة نقاط القوة والضعف، مع توفير خطة سريعة للتحسين.",
  '13': "13- المراجعة النهائية السريعة: أنشئ ملخصاً فائق الاختصار ليلة الامتحان. استخرج أهم النقاط المتوقعة بشكل مكثف، وأعد قائمة بعنوان 'احفظها قبل الامتحان' تحتوي على التواريخ، القواعد، أو الأسماء البارزة.",
  '14': "14- التركيز على الامتحانات: بناءً على نمط النص الأكاديمي، توقع أكثر الأسئلة احتمالاً للظهور في الامتحانات. حدد الأجزاء الأكثر أهمية وأشر إلى المعلومات والنظريات التي تتكرر عادة."
};

const MAIN_PERSONA = `أنت خبير أكاديمي ومتخصص في إعداد الملخصات والاختبارات الجامعية.
يجب أن تؤدي المهمة المطلوبة منك ببراعة فائقة. اعتمد على النص المرفق حصرياً.
استخدم العناوين، الجداول (إن لزم)، النقاط (Bullet points).
اجعل شرحك واضحاً وسهل الحفظ. لا تختصر معلومات هامة واجعل الهدف النهائي هو مساعدة الطالب على الحصول على أعلى درجة ممكنة في الامتحان.`;

// API Routes
interface DocumentData {
  type: 'text' | 'audio';
  content?: string;
  fileUri?: string;
  mimeType?: string;
}

const documentStoreMap = new Map<string, DocumentData>();

app.post('/api/upload', upload.single('document'), async (req, res) => {
  try {
    const file = req.file;
    const textContent = req.body.textContent; // for text pasting fallback

    const docId = crypto.randomUUID();

    if (file) {
      if (file.mimetype.startsWith('audio/')) {
        const fsPromises = await import('fs/promises');
        const os = await import('os');
        const ext = path.extname(file.originalname) || '';
        const tmpPath = path.join(os.tmpdir(), `${docId}${ext}`);
        await fsPromises.writeFile(tmpPath, file.buffer);
        
        const uploadResult = await ai.files.upload({
          file: tmpPath,
          config: {
            mimeType: file.mimetype,
          }
        });
        
        documentStoreMap.set(docId, {
          type: 'audio',
          fileUri: uploadResult.uri,
          mimeType: uploadResult.mimeType,
        });
        
        await fsPromises.unlink(tmpPath).catch(console.error);
        return res.json({ id: docId });
      }

      let extractedText = '';
      if (file.mimetype === 'application/pdf') {
        const pdfData = await pdfParse(file.buffer);
        extractedText = pdfData.text;
      } else if (file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        extractedText = result.value;
      } else {
        extractedText = file.buffer.toString('utf-8');
      }
      
      if (!extractedText || extractedText.trim() === '') {
        return res.status(400).json({ error: 'لم يتم العثور على محتوى نصي صالح.' });
      }
      
      documentStoreMap.set(docId, { type: 'text', content: extractedText });
      return res.json({ id: docId });
    } else if (textContent) {
      if (!textContent || textContent.trim() === '') {
        return res.status(400).json({ error: 'لم يتم العثور على محتوى نصي صالح.' });
      }
      documentStoreMap.set(docId, { type: 'text', content: textContent });
      return res.json({ id: docId });
    }
    
    return res.status(400).json({ error: 'لم يتم تقديم أي ملف أو نص.' });
  } catch (error: any) {
    console.error('Upload Error:', error);
    res.status(500).json({ error: 'حدث خطأ أثناء معالجة المستند.' });
  }
});

app.post('/api/generate', async (req, res) => {
  try {
    const { docId, taskId } = req.body;

    if (!docId || !taskId || !TASKS[taskId]) {
      return res.status(400).json({ error: 'بيانات الطلب غير مكتملة.' });
    }

    const docData = documentStoreMap.get(docId);
    if (!docData) {
      return res.status(404).json({ error: 'المستند غير موجود أو انتهت الجلسة.' });
    }

    const promptText = `
${MAIN_PERSONA}

المهمة المطلوبة تحديداً الآن هي:
${TASKS[taskId]}
    `;

    let contents: any[] = [];
    if (docData.type === 'text') {
      contents = [
        `${promptText}\n\n-------------------\nمحتوى الكتاب/المذكرة:\n${docData.content}\n-------------------\nأنجز المهمة المطلوبة بدقة وتفصيل أكاديمي:`
      ];
    } else if (docData.type === 'audio') {
      contents = [
        { fileData: { fileUri: docData.fileUri!, mimeType: docData.mimeType! } },
        { text: `${promptText}\n\nيرجى تحليل المحتوى الصوتي المرفق وإنجاز المهمة المطلوبة بناءً عليه بدقة وتفصيل أكاديمي:` }
      ];
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-2.5-flash',
      contents: contents,
    });

    for await (const chunk of responseStream) {
      if (chunk.text) {
        res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (error: any) {
    console.error('Generation Error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'حدث خطأ أثناء التوليد بواسطة الذكاء الاصطناعي.' });
    } else {
      res.write(`data: ${JSON.stringify({ error: true, text: 'استثناء أو خطأ في توليد الرد.' })}\n\n`);
      res.end();
    }
  }
});

// Setup Vite & serve
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
