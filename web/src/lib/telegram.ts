import fs from 'fs';
import path from 'path';

interface Attachment {
  url: string; // e.g. /api/uploads/filename.jpg
  type: string; // IMAGE, VIDEO, FILE
}

interface Post {
  id: string;
  title?: string | null;
  content: string;
  attachments?: Attachment[];
}

interface Channel {
  id: string;
  name: string;
  platform: string;
  n8nTargetId: string;
  socialConnection?: {
    accessToken: string; // Decrypted bot token
    providerId: string;  // Chat ID
  };
}

const TELEGRAM_API = 'https://api.telegram.org/bot';

function getLocalFilePath(url: string): string {
  // Assuming URL is like /api/uploads/filename.ext
  // Real path is /app/data/uploads/filename.ext
  const filename = url.split('/').pop() || '';
  return path.join('/app/data/uploads', filename);
}

async function sendRequest(botToken: string, method: string, payload: Record<string, unknown> | FormData, isMultipart = false) {
  const url = `${TELEGRAM_API}${botToken}/${method}`;
  
  const options: RequestInit = {
    method: 'POST',
    // Зависший запрос задержал бы ответ очереди для остальных площадок
    signal: AbortSignal.timeout(120_000)
  };

  if (isMultipart) {
    options.body = payload as FormData; // FormData
  } else {
    options.headers = {
      'Content-Type': 'application/json',
    };
    options.body = JSON.stringify(payload);
  }

  const response = await fetch(url, options);
  const data = await response.json();

  if (!data.ok) {
    throw new Error(`Telegram API Error: ${data.description}`);
  }

  return data;
}

export async function sendMessage(botToken: string, chatId: string, text: string) {
  return sendRequest(botToken, 'sendMessage', {
    chat_id: chatId,
    text: text
  });
}

export async function sendPhoto(botToken: string, chatId: string, attachment: Attachment, caption?: string) {
  const formData = new FormData();
  formData.append('chat_id', chatId);
  if (caption) {
    formData.append('caption', caption);
  }

  const localPath = getLocalFilePath(attachment.url);
  const buffer = fs.readFileSync(localPath);
  const filename = path.basename(localPath);
  
  formData.append('photo', new Blob([buffer]), filename);

  return sendRequest(botToken, 'sendPhoto', formData, true);
}

export async function sendVideo(botToken: string, chatId: string, attachment: Attachment, caption?: string) {
  const formData = new FormData();
  formData.append('chat_id', chatId);
  if (caption) {
    formData.append('caption', caption);
  }

  const localPath = getLocalFilePath(attachment.url);
  const buffer = fs.readFileSync(localPath);
  const filename = path.basename(localPath);
  
  formData.append('video', new Blob([buffer]), filename);

  return sendRequest(botToken, 'sendVideo', formData, true);
}

export async function sendDocument(botToken: string, chatId: string, attachment: Attachment, caption?: string) {
  const formData = new FormData();
  formData.append('chat_id', chatId);
  if (caption) {
    formData.append('caption', caption);
  }

  const localPath = getLocalFilePath(attachment.url);
  const buffer = fs.readFileSync(localPath);
  const filename = path.basename(localPath);
  
  formData.append('document', new Blob([buffer]), filename);

  return sendRequest(botToken, 'sendDocument', formData, true);
}

export async function sendMediaGroup(botToken: string, chatId: string, attachments: Attachment[], caption?: string) {
  const formData = new FormData();
  formData.append('chat_id', chatId);

  interface TelegramMediaObj {
    type: string;
    media: string;
    caption?: string;
  }
  const mediaArray: TelegramMediaObj[] = [];

  attachments.forEach((att, index) => {
    const localPath = getLocalFilePath(att.url);
    const buffer = fs.readFileSync(localPath);
    const filename = path.basename(localPath);
    const attachName = `attach_${index}`;
    
    formData.append(attachName, new Blob([buffer]), filename);

    let type = 'document';
    if (att.type === 'IMAGE') type = 'photo';
    if (att.type === 'VIDEO') type = 'video';

    const mediaObj: TelegramMediaObj = {
      type: type,
      media: `attach://${attachName}`
    };

    // Attach caption only to the first media item
    if (index === 0 && caption) {
      mediaObj.caption = caption;
    }

    mediaArray.push(mediaObj);
  });

  formData.append('media', JSON.stringify(mediaArray));

  return sendRequest(botToken, 'sendMediaGroup', formData, true);
}

export async function publishToTelegram(post: Post, channel: Channel) {
  if (!channel.socialConnection) {
    throw new Error('Telegram connection is missing');
  }

  const botToken = channel.socialConnection.accessToken;
  const chatId = channel.socialConnection.providerId;
  const text = post.content || '';
  const attachments = post.attachments || [];
  // Подпись к медиа у Telegram не длиннее 1024 символов: длинный текст уходит отдельным сообщением
  const separateText = attachments.length > 0 && text.length > 1024;
  const caption = separateText ? '' : text;

  if (attachments.length === 0) {
    return sendMessage(botToken, chatId, text);
  }

  if (attachments.length === 1) {
    const att = attachments[0];
    if (att.type === 'IMAGE') {
      await sendPhoto(botToken, chatId, att, caption);
    } else if (att.type === 'VIDEO') {
      await sendVideo(botToken, chatId, att, caption);
    } else {
      await sendDocument(botToken, chatId, att, caption);
    }
  } else {
    // 2-10 attachments
    await sendMediaGroup(botToken, chatId, attachments.slice(0, 10), caption);
  }

  if (separateText) await sendMessage(botToken, chatId, text);
}
