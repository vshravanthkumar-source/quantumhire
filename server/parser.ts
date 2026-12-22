import crypto from 'crypto';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';

export interface ParsedResumeFile {
  fileType: 'pdf' | 'docx' | 'txt';
  text: string;
  fileHash: string;
  mimeType: string;
}

export function detectFileType(
  buffer: Buffer,
  originalName: string
): { fileType: 'pdf' | 'docx' | 'txt'; mimeType: string } | null {
  const lower = originalName.toLowerCase();

  // Check magic bytes for PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { fileType: 'pdf', mimeType: 'application/pdf' };
  }

  // Check magic bytes for DOCX (ZIP container: PK\x03\x04)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    lower.endsWith('.docx')
  ) {
    return {
      fileType: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  // Allow plain text / markdown resumes if valid UTF-8 and no excessive null bytes
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    const hasNull = sample.includes(0x00);
    if (!hasNull) {
      return { fileType: 'txt', mimeType: 'text/plain' };
    }
  }

  return null;
}

export async function parseResumeBuffer(
  buffer: Buffer,
  originalName: string,
  allowedTypes: Array<'pdf' | 'docx' | 'txt'>
): Promise<ParsedResumeFile> {
  const detected = detectFileType(buffer, originalName);
  if (!detected) {
    throw new Error(
      `Unsupported or invalid file "${originalName}". Upload a valid PDF, DOCX, or TXT resume.`
    );
  }
  if (!allowedTypes.includes(detected.fileType)) {
    throw new Error(
      `${detected.fileType.toUpperCase()} files are currently disabled in Settings → Resume Upload.`
    );
  }

  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  let text = '';

  if (detected.fileType === 'pdf') {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: true });
    text = Array.isArray(result.text) ? result.text.join('\n\n') : String(result.text ?? '');
  } else if (detected.fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value ?? '';
  } else {
    text = buffer.toString('utf8');
  }

  const normalized = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  return {
    fileType: detected.fileType,
    text: normalized,
    fileHash,
    mimeType: detected.mimeType,
  };
}
