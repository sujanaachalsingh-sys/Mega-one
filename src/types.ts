export type UserRole = 'student' | 'teacher' | 'staff' | 'admin';

export interface User {
  id: number;
  full_name: string;
  username?: string;
  email: string;
  role: UserRole;
  is_active: number;
  is_demo: number;
  avatar_initials: string;
  created_at?: string;
}

export interface StudentProfile {
  user_id: number;
  student_code: string;
  faculty: string;
  semester: string;
  batch_year: string;
  phone: string;
  bio: string;
}

export interface TeacherProfile {
  user_id: number;
  employee_code: string;
  department: string;
  subjects: string[];
  qualification: string;
  office_hours: string;
}

export interface StaffProfile {
  user_id: number;
  staff_code: string;
  department: string;
  shift_window: string;
  gate_assignment: string;
}

export interface AnswerItem {
  id: number;
  question_id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_department?: string;
  employee_code?: string;
  body: string;
  is_ai_verified: number;
  created_at: string;
  updated_at: string;
}

export interface QuestionItem {
  id: number;
  student_id: number;
  student_name: string;
  student_code?: string;
  faculty?: string;
  semester?: string;
  subject: string;
  ai_category: string;
  title: string;
  body: string;
  images: string[];
  status: 'pending' | 'answered' | 'archived';
  ai_draft_answer: string;
  ai_model_used: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  answers: AnswerItem[];
}

export interface NoticeItem {
  id: number;
  title: string;
  category: 'Exam' | 'Routine' | 'Holiday' | 'Event' | 'Workshop' | 'Program' | 'Operational';
  priority: 'normal' | 'important' | 'urgent';
  target_role: 'all' | 'student' | 'teacher' | 'staff';
  content: string;
  published_by: number;
  author_name: string;
  author_role: UserRole;
  event_date: string;
  is_pinned: number;
  is_demo: number;
  created_at: string;
}

export interface LearningResource {
  id: number;
  title: string;
  subject: string;
  category: 'Notes' | 'Slides' | 'Lab Manual' | 'Past Paper' | 'Reference';
  faculty: string;
  semester: string;
  description: string;
  content_url_or_summary: string;
  file_name: string;
  uploaded_by: number;
  uploaded_by_name: string;
  views_count: number;
  is_demo: number;
  created_at: string;
}

export interface QRTokenItem {
  id: number;
  code: string;
  gate_name: string;
  event_type: 'entry' | 'exit';
  created_by: number;
  creator_name: string;
  expires_at: string;
  is_active: number;
  created_at: string;
  qrDataUrl: string;
  scanUrl?: string;
}

export interface QRRecordItem {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  user_role: UserRole;
  student_code?: string;
  faculty?: string;
  semester?: string;
  gate_name: string;
  event_type: 'entry' | 'exit';
  status: 'pending_verification' | 'verified' | 'corrected' | 'rejected';
  scanned_at: string;
  verified_by?: number;
  verified_by_name?: string;
  verified_at?: string;
  correction_note: string;
  is_demo: number;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  link_tab: string;
  is_read: number;
  created_at: string;
}

export interface AuditLogItem {
  id: number;
  actor_id?: number;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface AnalyticsData {
  totals: {
    totalUsers: number;
    activeUsers: number;
    totalQuestions: number;
    totalAnswers: number;
    totalNotices: number;
    totalResources: number;
    totalQrRecords: number;
    pendingVerifications: number;
  };
  usersByRole: Array<{ role: string; count: number }>;
  questionsByStatus: Array<{ status: string; count: number }>;
  questionsBySubject: Array<{ subject: string; count: number }>;
  noticesByCategory: Array<{ category: string; count: number }>;
  resourcesTop: Array<{ title: string; subject: string; category: string; views_count: number }>;
  qrByStatus: Array<{ status: string; count: number }>;
  qrDaily: Array<{ day: string; entries: number; exits: number }>;
}

export const SUBJECT_OPTIONS = [
  'Data Structures & Algorithms',
  'Database Management Systems',
  'Computer Networks',
  'Operating Systems',
  'Software Engineering',
  'Artificial Intelligence',
  'Web Technology',
  'Discrete Mathematics',
  'Microeconomics & Management',
  'Physics & Digital Logic',
];

export interface ComplaintItem {
  id: number;
  user_id: number;
  reporter_name: string;
  reporter_role: UserRole;
  category: 'Academic' | 'Infrastructure' | 'IT & Network' | 'Faculty & Grading' | 'Campus Security' | 'Other';
  title: string;
  description: string;
  priority: 'normal' | 'high' | 'urgent';
  is_anonymous: number;
  status: 'submitted' | 'under_review' | 'resolved' | 'dismissed';
  resolution_note: string;
  handled_by?: number;
  handler_name?: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export type AdminContactCategory =
  | 'General Inquiry'
  | 'Academic & Exam'
  | 'Fee & Scholarship'
  | 'ID & Verification'
  | 'Disciplinary / Conduct'
  | 'Attendance Follow-up'
  | 'Emergency / Urgent';

export interface AdminContactMessage {
  id: number;
  thread_id: number;
  sender_id?: number | null;
  sender_name: string;
  sender_role: UserRole | 'visitor';
  body: string;
  created_at: string;
}

export interface AdminContactThread {
  id: number;
  created_by?: number | null;
  initiated_by_role: UserRole | 'visitor';
  target_type: 'user' | 'role_group' | 'admin_office';
  target_user_id?: number | null;
  target_user_name?: string | null;
  target_user_email?: string | null;
  target_user_role?: UserRole | null;
  target_user_code?: string | null;
  target_role: string;
  target_faculty: string;
  creator_name?: string | null;
  creator_email?: string | null;
  creator_code?: string | null;
  visitor_name: string;
  visitor_email: string;
  visitor_phone: string;
  category: AdminContactCategory;
  priority: 'normal' | 'important' | 'urgent';
  subject: string;
  status: 'open' | 'replied' | 'resolved';
  is_demo: number;
  created_at: string;
  updated_at: string;
  messages: AdminContactMessage[];
}

export interface AdminContactDirectory {
  email: string;
  phone: string;
  emergencyPhone: string;
  officeHours: string;
  location: string;
}

export interface AdminContactCandidate {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  institutional_code: string;
  faculty?: string;
  semester?: string;
  department?: string;
}
export interface HomeworkSubmission {
  id: number;
  assignment_id: number;
  student_id: number;
  student_name?: string;
  student_code?: string;
  faculty?: string;
  semester?: string;
  assignment_title?: string;
  subject?: string;
  due_date?: string;
  submission_text: string;
  status: 'submitted' | 'completed' | 'not_done';
  grade: string;
  teacher_remark: string;
  submitted_at?: string;
  reviewer_name?: string;
  reviewed_at?: string;
}

export interface HomeworkAssignment {
  id: number;
  teacher_id: number;
  teacher_name: string;
  subject: string;
  faculty: string;
  semester: string;
  title: string;
  instructions: string;
  due_date: string;
  is_demo: number;
  created_at: string;
  mySubmission?: HomeworkSubmission | null;
}

export interface ProgrammingLesson {
  id: number;
  track: 'JavaScript' | 'Python' | 'C & DSA' | 'SQL';
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  description: string;
  starter_code: string;
  solution_hint: string;
  expected_output: string;
  order_index: number;
  progress: {
    status: 'in_progress' | 'completed';
    last_code: string;
    updated_at: string;
  } | null;
}

export interface AttendanceRecordItem {
  id: number;
  student_id: number;
  student_name: string;
  student_code?: string;
  faculty?: string;
  semester?: string;
  subject: string;
  attendance_date: string;
  status: 'present' | 'absent' | 'late';
  note: string;
  marked_by_name?: string;
  is_demo: number;
  created_at: string;
}

export type LeaveReasonCategory =
  | 'Medical / Illness'
  | 'Family Emergency'
  | 'College / Official Event'
  | 'Travel / Transport'
  | 'Personal / Other';

export interface LeaveApplicationItem {
  id: number;
  student_id: number;
  student_name: string;
  student_code?: string;
  faculty?: string;
  semester?: string;
  teacher_id?: number | null;
  teacher_name?: string | null;
  teacher_code?: string | null;
  subject: string;
  absence_date: string;
  end_date: string;
  reason_category: LeaveReasonCategory;
  title: string;
  description: string;
  status: 'pending' | 'accepted' | 'rejected';
  reviewer_remark: string;
  reviewed_by?: number | null;
  reviewer_name?: string | null;
  reviewed_at?: string | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

