import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/aiConfigHelper';
import { generateQaQuestionsForSubject } from '@/lib/editorialEngine';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminAuth())) {
      return NextResponse.json(
        { success: false, message: 'Administrative authentication required' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';

    if (!subject) {
      return NextResponse.json(
        { success: false, message: 'Please choose or enter a subject.' },
        { status: 400 }
      );
    }

    const result = await generateQaQuestionsForSubject(subject);

    return NextResponse.json({
      success: true,
      subject: result.subject,
      questions: result.questions,
      providerUsed: result.providerUsed,
      modelUsed: result.modelUsed,
    });
  } catch (error) {
    console.error('Error generating Q&A questions:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to generate Q&A questions',
      },
      { status: 500 }
    );
  }
}
