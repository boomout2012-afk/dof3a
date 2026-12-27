-- Printed page numbers for RAG citations.
--
-- chunks.page_number holds the page's position inside the source PDF, which is
-- not the number printed on the book page (covers and front matter shift it,
-- and books split into one PDF per unit restart at 1). Students were told to
-- open page 73 or page 3 and found something else.
--
-- printed page = chunks.page_number + documents.page_offset
-- NULL offset = not checked yet: the app hides page numbers for that book.
-- Fill it per book after checking one page by hand (docs/rag-page-numbers.md).
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS page_offset integer;

COMMENT ON COLUMN public.documents.page_offset IS
  'Printed page = chunks.page_number (position in the PDF) + page_offset. NULL hides page numbers for this book.';
