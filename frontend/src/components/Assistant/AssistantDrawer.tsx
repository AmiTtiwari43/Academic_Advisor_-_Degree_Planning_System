import React, { useState, useRef, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Sparkles,
  X,
  Send,
  ShieldAlert,
  BookOpen,
  ArrowRight,
} from 'lucide-react';
import { assistantApi, AssistantCitation, AssistantResponse } from '../../api/assistant';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../Badge/Badge';
import styles from './AssistantDrawer.module.css';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: AssistantCitation[];
  groundedSummary?: string;
}

function renderFormattedMessage(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className={styles.formattedText}>
      {lines.map((line, idx) => {
        const trimmed = line.trim();

        // Level 3/4 headers
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className={styles.msgH4}>
              {trimmed.replace(/^###\s+/, '')}
            </h4>
          );
        }
        if (trimmed.startsWith('#### ')) {
          return (
            <h5 key={idx} className={styles.msgH5}>
              {trimmed.replace(/^####\s+/, '')}
            </h5>
          );
        }

        // Inline formatting for **bold** and `code`
        const parts = line.split(/(\*\*.*?\*\*|`.*?`)/g);
        const formattedLine = parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code key={pIdx} className={styles.inlineCode}>
                {part.slice(1, -1)}
              </code>
            );
          }
          return part;
        });

        // Bullet items
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className={styles.bulletItem}>
              <span className={styles.bulletDot}>•</span>
              <span className={styles.bulletContent}>{formattedLine}</span>
            </div>
          );
        }

        // Numbered list items
        if (/^\d+\.\s/.test(trimmed)) {
          return (
            <div key={idx} className={styles.numberedItem}>
              {formattedLine}
            </div>
          );
        }

        // Empty line
        if (!trimmed) {
          return <div key={idx} className={styles.emptyLine} />;
        }

        // Standard paragraph line
        return (
          <p key={idx} className={styles.textLine}>
            {formattedLine}
          </p>
        );
      })}
    </div>
  );
}


interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  studentRecordId?: string;
}

interface RoleUiConfig {
  title: string;
  subtitle: string;
  welcomeTitle: string;
  welcomeDesc: string;
  placeholder: string;
  footerLabel: string;
  loadingText: string;
  suggestions: string[];
}

const ROLE_UI_DEFAULTS: Record<string, RoleUiConfig> = {
  STUDENT: {
    title: 'Academic AI Advisor',
    subtitle: 'Student Degree Planning & Progress Advisor',
    welcomeTitle: 'Degree Planning & Curriculum Assistant',
    welcomeDesc:
      'Ask questions about course prerequisite chains, graduation progress, or remaining degree requirements.',
    placeholder: 'Ask about prerequisites, degree progress, courses...',
    footerLabel: 'Institutional Degree Planning',
    loadingText: 'Reviewing degree requirements...',
    suggestions: [
      'Can I take CS201 next semester?',
      'How many remaining credits do I need to graduate?',
      'Am I eligible for CS301?',
      'What courses are available in my degree curriculum?',
    ],
  },
  MENTOR: {
    title: 'Mentor AI Copilot',
    subtitle: 'Advisee Progress, Backlogs & Plan Review Assistant',
    welcomeTitle: 'Faculty Mentor & Advisee Assistant',
    welcomeDesc:
      'Inspect summaries of your assigned students, pending plan reviews, backlog risks, and curriculum prerequisites.',
    placeholder: 'Ask about your assigned students, backlogs, risk alerts, or plan reviews...',
    footerLabel: 'Mentor Advisee Oversight',
    loadingText: 'Inspecting assigned advisee records...',
    suggestions: [
      'Summarize my assigned students and their CGPA',
      'Which of my advisees have backlogs or risk alerts?',
      'How many degree plans are awaiting my review?',
      'Check prerequisite rules for CS301',
    ],
  },
  HOD: {
    title: 'HOD Departmental AI',
    subtitle: 'Mentor Capacity (Max 10), Rectifications & Risk Oversight',
    welcomeTitle: 'Department Head Governance & Oversight Assistant',
    welcomeDesc:
      'Monitor mentor workload limits (10 students/mentor), unassigned students, curriculum rectifications, and departmental academic risks.',
    placeholder: 'Ask about mentor capacity, rectifications, at-risk students, or backlog stats...',
    footerLabel: 'HOD Department Governance',
    loadingText: 'Reviewing departmental records...',
    suggestions: [
      'Show mentor capacity utilization (max 10 students)',
      'Summarize pending curriculum rectifications',
      'Which students have backlogs or critical academic risk?',
      'Show department unassigned students and review queue',
    ],
  },
  COORDINATOR: {
    title: 'Coordinator AI Assistant',
    subtitle: 'Curriculum Catalog, Approvals & Cohort Operations',
    welcomeTitle: 'Programme Coordinator & Catalog Assistant',
    welcomeDesc:
      'Track accredited programmes, published curriculum versions, pending faculty verifications, and student/faculty monitoring metrics.',
    placeholder: 'Ask about programmes, curriculum versions, pending faculty sign-ups, or student metrics...',
    footerLabel: 'Coordinator Operations',
    loadingText: 'Querying curriculum & directory data...',
    suggestions: [
      'Summarize active programmes and curriculum versions',
      'How many pending sign-up requests need verification?',
      'Show faculty workload and student backlog summary',
      'Check prerequisite structure for CS301',
    ],
  },
  ADMIN: {
    title: 'Admin Operations AI',
    subtitle: 'Directory Governance, Sign-Up Approvals & Monitoring',
    welcomeTitle: 'Institutional Administration & Monitoring Assistant',
    welcomeDesc:
      'Query live institutional directory counts, pending faculty/HOD approvals, faculty capacity loads, and student result/backlog monitoring summaries.',
    placeholder: 'Ask about directory counts, pending approvals, faculty loads, or student backlogs...',
    footerLabel: 'Admin Directory & Monitoring',
    loadingText: 'Querying institutional monitoring data...',
    suggestions: [
      'Show university directory counts across roles',
      'List pending faculty sign-up requests awaiting approval',
      'Which students have active backlogs or critical risk?',
      'Summarize faculty mentor assignments and workload',
    ],
  },
};

const normalizeUiRole = (rawRole?: string | null, isSuperuser?: boolean): string => {
  if (!rawRole) {
    return isSuperuser ? 'ADMIN' : 'STUDENT';
  }
  const upper = rawRole.toUpperCase();
  if (upper === 'ADVISOR' || upper === 'FACULTY') return 'MENTOR';
  if (upper === 'MODERATOR') return 'COORDINATOR';
  return ROLE_UI_DEFAULTS[upper] ? upper : 'STUDENT';
};

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  isOpen,
  onClose,
  studentRecordId,
}) => {
  const { activeRole, user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const clientRoleKey = normalizeUiRole(activeRole, Boolean(user?.is_superuser));

  // Fetch role-tailored capabilities
  const { data: capabilities } = useQuery({
    queryKey: ['assistant-capabilities', user?.id || 'anon', clientRoleKey],
    queryFn: () => assistantApi.getCapabilities(),
    staleTime: 1000 * 60 * 5,
    enabled: isOpen,
  });

  const effectiveRoleKey = normalizeUiRole(
    capabilities?.role || activeRole,
    Boolean(user?.is_superuser)
  );
  const roleUi = ROLE_UI_DEFAULTS[effectiveRoleKey] || ROLE_UI_DEFAULTS.STUDENT;
  const assistantTitle = capabilities?.assistant_title || roleUi.title;
  const assistantSubtitle = capabilities?.assistant_subtitle || roleUi.subtitle;
  const welcomeTitle = capabilities?.welcome_title || roleUi.welcomeTitle;
  const welcomeDesc = capabilities?.welcome_description || roleUi.welcomeDesc;
  const inputPlaceholder = capabilities?.input_placeholder || roleUi.placeholder;
  const suggestionChips =
    capabilities?.suggested_prompts && capabilities.suggested_prompts.length > 0
      ? capabilities.suggested_prompts
      : roleUi.suggestions;

  // Clear stale thread when switching active persona/user
  useEffect(() => {
    setMessages([]);
  }, [user?.id, clientRoleKey]);

  // Query mutation
  const queryMutation = useMutation({
    mutationFn: (prompt: string) =>
      assistantApi.query({
        prompt,
        student_record_id: studentRecordId,
      }),
    onSuccess: (data: AssistantResponse) => {
      const assistantMsg: Message = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: data.answer,
        citations: data.citations,
        groundedSummary: data.grounded_context_summary,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    },
    onError: (err: unknown) => {
      const axiosErr = err as { response?: { data?: { detail?: string; error?: string } } };
      const errMsg: Message = {
        id: `assistant-err-${Date.now()}`,
        role: 'assistant',
        text:
          axiosErr?.response?.data?.detail ||
          axiosErr?.response?.data?.error ||
          'Unable to complete query. Please ensure you are logged in with an active institutional context.',
      };
      setMessages((prev) => [...prev, errMsg]);
    },
  });

  // Scroll to bottom on new message
  useEffect(() => {
    if (chatBottomRef.current && typeof chatBottomRef.current.scrollIntoView === 'function') {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, queryMutation.isPending]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSend = (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || queryMutation.isPending) return;

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    queryMutation.mutate(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      className={styles.overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-drawer-title"
    >
      <div className={styles.drawer}>
        {/* Header */}
        <div className={styles.drawerHeader}>
          <div className={styles.titleArea}>
            <div className={styles.iconWrapper}>
              <Sparkles size={20} />
            </div>
            <div className={styles.headerText}>
              <h2 id="assistant-drawer-title" className={styles.drawerTitle}>
                {assistantTitle}
              </h2>
              <span className={styles.headerSubtext}>{assistantSubtitle}</span>
            </div>
          </div>
          <div className={styles.headerActions}>
            <Badge variant="info" size="sm">
              {effectiveRoleKey}
            </Badge>
            <Badge variant="teal" size="sm">
              Online
            </Badge>
            <button
              type="button"
              className={styles.closeButton}
              onClick={onClose}
              aria-label="Close Assistant Drawer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Disclaimer Banner */}
        <div className={styles.disclaimerBanner} role="note">
          <ShieldAlert size={16} className={styles.disclaimerIcon} />
          <span>
            {capabilities?.disclaimer ||
              'Academic guidance is for degree planning purposes only. Official approvals and substitutions require your faculty advisor.'}
          </span>
        </div>

        {/* Chat Body */}
        <div className={styles.chatBody}>
          {messages.length === 0 ? (
            <div className={styles.welcomeCard}>
              <div className={styles.welcomeIcon}>
                <BookOpen size={24} />
              </div>
              <h3 className={styles.welcomeTitle}>{welcomeTitle}</h3>
              <p className={styles.welcomeDesc}>{welcomeDesc}</p>
              <div className={styles.suggestionsTitle}>Suggested Inquiries</div>
              <div className={styles.suggestionChips}>
                {suggestionChips.map((suggestion, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={styles.suggestionChip}
                    onClick={() => handleSend(suggestion)}
                  >
                    <span>{suggestion}</span>
                    <ArrowRight size={14} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`${styles.messageRow} ${
                  msg.role === 'user' ? styles.userMessageRow : styles.assistantMessageRow
                }`}
              >
                {msg.role === 'user' ? (
                  <div className={styles.userBubble}>{msg.text}</div>
                ) : (
                  <div className={styles.assistantBubble}>
                    {renderFormattedMessage(msg.text)}
                  </div>
                )}
              </div>
            ))
          )}

          {queryMutation.isPending && (
            <div className={`${styles.messageRow} ${styles.assistantMessageRow}`}>
              <div className={styles.loadingBubble}>
                <div className={styles.spinner} />
                <span>{roleUi.loadingText}</span>
              </div>
            </div>
          )}

          <div ref={chatBottomRef} />
        </div>

        {/* Footer Input */}
        <div className={styles.drawerFooter}>
          <form
            className={styles.inputForm}
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
          >
            <div className={styles.inputWrapper}>
              <textarea
                ref={inputRef}
                rows={2}
                className={styles.queryInput}
                placeholder={inputPlaceholder}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={queryMutation.isPending}
                aria-label="Assistant prompt input"
              />
              <button
                type="submit"
                className={styles.sendButton}
                disabled={!inputValue.trim() || queryMutation.isPending}
                aria-label="Send query"
              >
                <Send size={16} />
              </button>
            </div>
            <div className={styles.inputFooterText}>
              <span>Enter to send · Shift+Enter for newline</span>
              <span>{roleUi.footerLabel}</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
