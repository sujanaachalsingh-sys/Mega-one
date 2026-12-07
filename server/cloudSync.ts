import { and, desc, eq } from 'drizzle-orm';
import { isPostgresConfigured, pgDb } from '../src/db/index.ts';
import {
  assignmentSubmissions,
  assignments,
  attendanceRecords,
  campusNotices,
  users as pgUsers,
} from '../src/db/schema.ts';

function sanitizeDbError(err: unknown, context: string): Error {
  console.error(`[Cloud SQL] ${context}:`, err);
  return new Error('Database operation failed.', { cause: err });
}

export async function upsertPgUser(params: {
  uid: string;
  email: string;
  fullName: string;
  role: string;
}): Promise<void> {
  if (!isPostgresConfigured()) return;
  try {
    await pgDb
      .insert(pgUsers)
      .values({
        uid: params.uid,
        email: params.email.toLowerCase(),
        fullName: params.fullName,
        role: params.role,
      })
      .onConflictDoUpdate({
        target: pgUsers.uid,
        set: {
          email: params.email.toLowerCase(),
          fullName: params.fullName,
          role: params.role,
        },
      });
  } catch (err) {
    throw sanitizeDbError(err, 'upsertPgUser');
  }
}

export async function syncAttendanceRecordToPg(params: {
  userUid: string;
  studentName: string;
  studentCode?: string;
  subjectOrGate: string;
  eventType: string;
  status: string;
  note?: string;
  recordedBy: string;
}): Promise<void> {
  if (!isPostgresConfigured()) return;
  try {
    await pgDb.insert(attendanceRecords).values({
      userUid: params.userUid,
      studentName: params.studentName,
      studentCode: params.studentCode || '',
      subjectOrGate: params.subjectOrGate,
      eventType: params.eventType,
      status: params.status,
      note: params.note || '',
      recordedBy: params.recordedBy,
    });
  } catch (err) {
    throw sanitizeDbError(err, 'syncAttendanceRecordToPg');
  }
}

export async function listPgAttendance(userUid?: string) {
  if (!isPostgresConfigured()) return [];
  try {
    if (userUid) {
      return await pgDb
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.userUid, userUid))
        .orderBy(desc(attendanceRecords.recordedAt))
        .limit(100);
    }
    return await pgDb.select().from(attendanceRecords).orderBy(desc(attendanceRecords.recordedAt)).limit(100);
  } catch (err) {
    throw sanitizeDbError(err, 'listPgAttendance');
  }
}

export async function syncNoticeToPg(params: {
  title: string;
  category: string;
  priority: string;
  targetRole: string;
  content: string;
  eventDate?: string;
  authorUid: string;
  authorName: string;
  isPinned: boolean;
}): Promise<void> {
  if (!isPostgresConfigured()) return;
  try {
    await pgDb.insert(campusNotices).values({
      title: params.title,
      category: params.category,
      priority: params.priority,
      targetRole: params.targetRole,
      content: params.content,
      eventDate: params.eventDate || '',
      authorUid: params.authorUid,
      authorName: params.authorName,
      isPinned: params.isPinned,
    });
  } catch (err) {
    throw sanitizeDbError(err, 'syncNoticeToPg');
  }
}

export async function listPgNotices() {
  if (!isPostgresConfigured()) return [];
  try {
    return await pgDb.select().from(campusNotices).orderBy(desc(campusNotices.createdAt)).limit(50);
  } catch (err) {
    throw sanitizeDbError(err, 'listPgNotices');
  }
}

export async function syncAssignmentToPg(params: {
  subject: string;
  faculty: string;
  semester: string;
  title: string;
  instructions: string;
  dueDate: string;
  teacherUid: string;
  teacherName: string;
}): Promise<number | null> {
  if (!isPostgresConfigured()) return null;
  try {
    const [inserted] = await pgDb
      .insert(assignments)
      .values({
        subject: params.subject,
        faculty: params.faculty,
        semester: params.semester,
        title: params.title,
        instructions: params.instructions,
        dueDate: params.dueDate,
        teacherUid: params.teacherUid,
        teacherName: params.teacherName,
      })
      .returning({ id: assignments.id });
    return inserted?.id ?? null;
  } catch (err) {
    throw sanitizeDbError(err, 'syncAssignmentToPg');
  }
}

export async function syncAssignmentSubmissionToPg(params: {
  assignmentTitle: string;
  subject: string;
  dueDate: string;
  faculty: string;
  semester: string;
  instructions: string;
  teacherUid: string;
  teacherName: string;
  studentUid: string;
  studentName: string;
  studentCode: string;
  submissionText: string;
  status: 'submitted' | 'completed' | 'not_done';
  grade?: string;
  teacherRemark?: string;
}): Promise<void> {
  if (!isPostgresConfigured()) return;
  try {
    let [pgAssignment] = await pgDb
      .select()
      .from(assignments)
      .where(and(eq(assignments.title, params.assignmentTitle), eq(assignments.subject, params.subject)))
      .limit(1);

    if (!pgAssignment) {
      [pgAssignment] = await pgDb
        .insert(assignments)
        .values({
          subject: params.subject,
          faculty: params.faculty,
          semester: params.semester,
          title: params.assignmentTitle,
          instructions: params.instructions,
          dueDate: params.dueDate,
          teacherUid: params.teacherUid,
          teacherName: params.teacherName,
        })
        .returning();
    }

    const [existingSub] = await pgDb
      .select()
      .from(assignmentSubmissions)
      .where(
        and(
          eq(assignmentSubmissions.assignmentId, pgAssignment.id),
          eq(assignmentSubmissions.studentUid, params.studentUid)
        )
      )
      .limit(1);

    if (existingSub) {
      await pgDb
        .update(assignmentSubmissions)
        .set({
          submissionText: params.submissionText || existingSub.submissionText,
          status: params.status,
          grade: params.grade ?? existingSub.grade,
          teacherRemark: params.teacherRemark ?? existingSub.teacherRemark,
          reviewedAt: params.status !== 'submitted' ? new Date() : existingSub.reviewedAt,
        })
        .where(eq(assignmentSubmissions.id, existingSub.id));
    } else {
      await pgDb.insert(assignmentSubmissions).values({
        assignmentId: pgAssignment.id,
        studentUid: params.studentUid,
        studentName: params.studentName,
        studentCode: params.studentCode,
        submissionText: params.submissionText,
        status: params.status,
        grade: params.grade || '',
        teacherRemark: params.teacherRemark || '',
        reviewedAt: params.status !== 'submitted' ? new Date() : null,
      });
    }
  } catch (err) {
    throw sanitizeDbError(err, 'syncAssignmentSubmissionToPg');
  }
}

export async function listPgAssignments() {
  if (!isPostgresConfigured()) return [];
  try {
    return await pgDb.query.assignments.findMany({
      with: { submissions: true },
      orderBy: [desc(assignments.createdAt)],
    });
  } catch (err) {
    throw sanitizeDbError(err, 'listPgAssignments');
  }
}
