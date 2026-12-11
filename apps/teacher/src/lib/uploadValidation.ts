/** Client-side checks for the chapter upload form; the server repeats them. */
const MAX_BYTES = 20 * 1024 * 1024;

export type FieldErrors = Partial<Record<'subject' | 'title' | 'pdf' | 'notes', string>>;

export function validateUpload(form: FormData): FieldErrors {
  const errors: FieldErrors = {};
  const subject = form.get('subject');
  const title = form.get('title');
  const pdf = form.get('pdf');
  const notes = form.get('notes');
  if (typeof subject !== 'string' || subject.trim() === '') errors.subject = 'Enter a subject.';
  if (typeof title !== 'string' || title.trim() === '') errors.title = 'Enter a chapter title.';
  if (!(pdf instanceof File) || pdf.size === 0) {
    errors.pdf = 'Choose the chapter PDF.';
  } else if (pdf.type !== 'application/pdf' && !pdf.name.toLowerCase().endsWith('.pdf')) {
    errors.pdf = 'The chapter file must be a PDF.';
  } else if (pdf.size > MAX_BYTES) {
    errors.pdf = 'The PDF is larger than 20 MB.';
  }
  if (notes instanceof File && notes.size > 0) {
    if (!/\.(txt|md)$/i.test(notes.name)) errors.notes = 'Notes must be a .txt or .md file.';
    else if (notes.size > MAX_BYTES) errors.notes = 'The notes file is larger than 20 MB.';
  }
  return errors;
}
