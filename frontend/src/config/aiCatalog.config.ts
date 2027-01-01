import { TColors } from '@/types/colors.type';
import { TIcons } from '@/types/icons.type';

export type TAiCategoryId = 'conversation' | 'vision' | 'speech';
export type TAiServiceKey = 'backend' | 'rag' | 'preview';
export type TAiModuleStatus = 'active' | 'preview';

export interface IAiCategory {
	id: TAiCategoryId;
	label: string;
	enLabel: string;
	i18nKey: string;
	description: string;
	enDescription: string;
	color: TColors;
}

export interface IAiModule {
	id: string;
	category: TAiCategoryId;
	to: string;
	title: string;
	enTitle: string;
	navText: string;
	shortDesc: string;
	enShortDesc: string;
	icon: TIcons;
	color: TColors;
	service: TAiServiceKey;
	endpoint?: string;
	status: TAiModuleStatus;
	starterPrompts?: string[];
	enStarterPrompts?: string[];
}

export const AI_CATEGORIES: IAiCategory[] = [
	{
		id: 'conversation',
		label: 'Hội thoại & Tri thức',
		enLabel: 'Conversation & Knowledge',
		i18nKey: 'Conversation & Knowledge',
		description: 'Trợ lý hội thoại đa năng, RAG tiếng Việt, lập trình và soạn thảo HR.',
		enDescription: 'General chat assistant, Vietnamese RAG, coding AI, and HR JD drafting.',
		color: 'emerald',
	},
	{
		id: 'vision',
		label: 'Hình ảnh & Thị giác',
		enLabel: 'Vision & Images',
		i18nKey: 'Vision & Images',
		description: 'Tạo ảnh từ văn bản, chuyển nét phác thảo, chỉnh sửa và phân vùng vật thể.',
		enDescription:
			'Text-to-image generation, sketch-to-image, object editing, and segmentation.',
		color: 'amber',
	},
	{
		id: 'speech',
		label: 'Giọng nói & Đa phương tiện',
		enLabel: 'Speech & Multimedia',
		i18nKey: 'Speech & Multimedia',
		description: 'Tổng hợp giọng nói (TTS), nhận diện giọng nói (STT) và tạo video AI.',
		enDescription: 'Text-to-speech synthesis, speech transcription, and AI video generation.',
		color: 'violet',
	},
];

export const AI_MODULES: IAiModule[] = [
	// --- Hội thoại & Tri thức ---
	{
		id: 'chat-bot',
		category: 'conversation',
		to: '/ai/chat/chat-bot',
		title: 'AI Chat Bot Đa năng',
		enTitle: 'AI Chat Bot',
		navText: 'AI Chat Bot',
		shortDesc: 'Hội thoại đa lượt, hỏi đáp tổng hợp và tóm tắt nội dung.',
		enShortDesc: 'Multi-turn Q&A, brainstorming, and summarization.',
		icon: 'HeroChatBubbleLeftRight',
		color: 'emerald',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/chat',
		status: 'active',
		enStarterPrompts: [
			'Compare RAG and fine-tuning for a company chatbot.',
			'Plan an eight-week Python and AI course.',
			'Write an email moving our meeting to Thursday.',
		],
		starterPrompts: [
			'So sánh nhanh kiến trúc RAG và Fine-tuning cho chatbot doanh nghiệp.',
			'Gợi ý kế hoạch học Python & AI Engineer trong 8 tuần.',
			'Viết email chuyên nghiệp xin dời lịch họp dự án sang thứ 5.',
		],
	},
	{
		id: 'rag-chat-bot',
		category: 'conversation',
		to: '/ai/chat/rag-chat-bot',
		title: 'Tư vấn Tri thức RAG Tiếng Việt',
		enTitle: 'Vietnamese RAG Assistant',
		navText: 'RAG Chat Bot',
		shortDesc: 'Tư vấn dựa trên thông tin sản phẩm và giá trong MongoDB.',
		enShortDesc: 'Get product advice based on the MongoDB catalog and prices.',
		icon: 'DuoChat5',
		color: 'emerald',
		service: 'rag',
		endpoint: '/api/rag/search',
		status: 'active',
		enStarterPrompts: [
			'Suggest a camera phone around 25 million VND.',
			'Are there any flagship phone offers?',
			'Hello, how can you help?',
		],
		starterPrompts: [
			'Tư vấn giúp mình điện thoại chụp ảnh đẹp tầm 25 triệu.',
			'Cửa hàng đang có ưu đãi gì cho các dòng máy flagship?',
			'Xin chào, bạn có thể hỗ trợ những gì?',
		],
	},
	{
		id: 'lang-chain-chat',
		category: 'conversation',
		to: '/ai/chat/lang-chain-chat',
		title: 'Hội thoại Đa phiên (Multi-Session)',
		enTitle: 'Multi-Session Chat',
		navText: 'Multi-Session Chat',
		shortDesc: 'Hai phiên trò chuyện độc lập với bộ nhớ ngữ cảnh tách biệt ở tầng máy chủ.',
		enShortDesc: 'Two isolated conversations with independent server-side session memory.',
		icon: 'DuoChat6',
		color: 'blue',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/lang-chain-chat',
		status: 'active',
	},
	{
		id: 'code',
		category: 'conversation',
		to: '/ai/chat/code',
		title: 'Trợ lý Lập trình (Code AI)',
		enTitle: 'Code Assistant',
		navText: 'Code Assistant',
		shortDesc: 'Sinh mã nguồn, giải thích thuật toán và review code với tô màu cú pháp.',
		enShortDesc:
			'Generate code, explain algorithms, and review snippets with syntax highlighting.',
		icon: 'HeroCommandLine',
		color: 'sky',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/chat',
		status: 'active',
		enStarterPrompts: [
			'Write a React 19 debounce hook in TypeScript.',
			'Validate Vietnamese phone numbers in Python.',
			'Find the top five customers by monthly spend with SQL.',
		],
		starterPrompts: [
			'Viết custom hook useDebounce bằng TypeScript cho React 19.',
			'Viết hàm Python kiểm tra và chuẩn hoá số điện thoại Việt Nam.',
			'Tối ưu truy vấn SQL tìm top 5 khách hàng chi tiêu cao nhất tháng.',
		],
	},
	{
		id: 'smart-hr',
		category: 'conversation',
		to: '/ai/chat/smart-hr',
		title: 'Smart HR — Tạo Mô tả Công việc (JD)',
		enTitle: 'Smart HR — JD Generator',
		navText: 'Smart HR JD',
		shortDesc: 'Tạo đồng thời nhiều phương án JD chuyên nghiệp theo chức danh tuyển dụng.',
		enShortDesc: 'Draft multiple structured Markdown job descriptions from a role title.',
		icon: 'HeroDocumentText',
		color: 'blue',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/generate-jd',
		status: 'active',
		enStarterPrompts: [
			'Machine learning engineer',
			'Senior Next.js developer',
			'Product manager',
		],
		starterPrompts: [
			'Kỹ sư AI / Machine Learning',
			'Senior Next.js Frontend Engineer',
			'Product Manager (SaaS / AI)',
		],
	},
	// --- Hình ảnh & Thị giác ---
	{
		id: 'photo',
		category: 'vision',
		to: '/ai/chat/photo',
		title: 'Tạo & Biến thể Ảnh AI',
		enTitle: 'AI Photo Studio',
		navText: 'Photo Studio',
		shortDesc: 'Sinh ảnh 1024×1024 từ mô tả tiếng Việt/Anh và tạo biến thể trực tiếp.',
		enShortDesc: 'Generate 1024×1024 images from prompts and create variations directly.',
		icon: 'HeroPhoto',
		color: 'amber',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/generate-image',
		status: 'active',
		enStarterPrompts: [
			'A warm café at sunset in Da Lat.',
			'A simple logo with a lotus leaf and lightning bolt.',
			'A futuristic desk in blue and purple.',
		],
		starterPrompts: [
			'Quán cà phê hiện đại tại Đà Lạt lúc hoàng hôn, ánh đèn vàng ấm áp, phong cách điện ảnh.',
			'Logo tối giản hình tia chớp kết hợp lá sen xanh cho ứng dụng công nghệ Việt Nam.',
			'Bàn làm việc lập trình viên tối giản phong cách futuristic tông màu xanh dương tím.',
		],
	},
	{
		id: 'sketch-to-image',
		category: 'vision',
		to: '/ai/chat/sketch-to-image',
		title: 'Phác thảo thành Ảnh (Sketch to Image)',
		enTitle: 'Sketch to Image',
		navText: 'Sketch to Image',
		shortDesc: 'Vẽ nét phác thảo trên canvas và chuyển hoá thành hình minh hoạ hoàn chỉnh.',
		enShortDesc: 'Draw rough sketches on a canvas and transform them into polished visuals.',
		icon: 'HeroPencil',
		color: 'amber',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/sketch-to-image',
		status: 'active',
	},
	{
		id: 'replace-object',
		category: 'vision',
		to: '/ai/chat/replace-object',
		title: 'Chỉnh sửa & Thay thế Vật thể',
		enTitle: 'Object Replacement',
		navText: 'Object Replacement',
		shortDesc: 'Tải ảnh lên, tô vùng mask cần chỉnh sửa và nhập mô tả thay thế vật thể.',
		enShortDesc: 'Upload an image, paint a mask area, and describe the replacement object.',
		icon: 'HeroSparkles',
		color: 'amber',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/replace-object',
		status: 'active',
	},
	{
		id: 'segment-inpaint',
		category: 'vision',
		to: '/ai/chat/segment-inpaint',
		title: 'Phân vùng và sửa ảnh',
		enTitle: 'SAM image editor',
		navText: 'Phân vùng ảnh',
		shortDesc:
			'Chọn vật thể bằng SlimSAM trên máy chủ, tải mặt nạ hoặc thay vùng đã chọn bằng AI.',
		enShortDesc: 'Select an object with SlimSAM, download its mask or edit it with AI.',
		icon: 'HeroSquaresPlus',
		color: 'emerald',
		service: 'rag',
		endpoint: '/api/rag/segment-data',
		status: 'active',
	},
	// --- Giọng nói & Đa phương tiện ---
	{
		id: 'text-to-speech',
		category: 'speech',
		to: '/ai/chat/text-to-speech',
		title: 'Chuyển Văn bản thành Giọng nói (TTS)',
		enTitle: 'Text to Speech (TTS)',
		navText: 'Text to Speech',
		shortDesc: 'Chuyển đổi đoạn văn bản thành âm thanh MP3 và phát sóng âm trực tiếp.',
		enShortDesc: 'Synthesize text into MP3 speech with interactive waveform playback.',
		icon: 'HeroMusicalNote',
		color: 'violet',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/audio',
		status: 'active',
		enStarterPrompts: ['Welcome to Viet AI Hub.', 'The sky is clear over Hanoi today.'],
		starterPrompts: [
			'Chào mừng bạn đến với Viet AI Hub — nền tảng ứng dụng trí tuệ nhân tạo tiếng Việt.',
			'Hôm nay thời tiết Hà Nội mát mẻ, rất thích hợp cho một tách cà phê sữa đá.',
		],
	},
	{
		id: 'speech-recognition',
		category: 'speech',
		to: '/ai/chat/speech-recognition',
		title: 'Nhận diện Giọng nói (Speech to Text)',
		enTitle: 'Speech to Text (STT)',
		navText: 'Speech to Text',
		shortDesc: 'Thu âm trực tiếp từ microphone trình duyệt và phiên âm thành văn bản.',
		enShortDesc: 'Record directly from your microphone and transcribe speech into text.',
		icon: 'HeroMicrophone',
		color: 'violet',
		service: 'backend',
		endpoint: '/api/backend/ai-demos/speech-to-text',
		status: 'active',
	},
	{
		id: 'video',
		category: 'speech',
		to: '/ai/chat/video',
		title: 'Tạo video AI',
		enTitle: 'AI Video Studio',
		navText: 'Tạo video',
		shortDesc: 'Mô tả câu chuyện, xem trước và tải video MP4.',
		enShortDesc: 'Describe a story, preview the video and download the MP4.',
		icon: 'HeroFilm',
		color: 'violet',
		service: 'rag',
		endpoint: '/api/rag/video',
		status: 'active',
	},
];

export const AI_MODULE_BY_ID: Record<string, IAiModule> = Object.fromEntries(
	AI_MODULES.map((mod) => [mod.id, mod]),
);

export const getAiModuleById = (id: string): IAiModule => AI_MODULE_BY_ID[id];

export function getLocalizedCategory(cat: IAiCategory, lang: string) {
	const isEn = lang === 'en';
	return {
		label: isEn ? cat.enLabel : cat.label,
		description: isEn ? cat.enDescription : cat.description,
	};
}

export function getLocalizedModule(mod: IAiModule, lang: string) {
	const isEn = lang === 'en';
	return {
		title: isEn ? mod.enTitle : mod.title,
		shortDesc: isEn ? mod.enShortDesc : mod.shortDesc,
	};
}
