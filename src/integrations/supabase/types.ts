export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      events: {
        Row: {
          actual_debate_start_time: string | null
          created_at: string
          debate_accumulated_pause: number | null
          debate_pause_time: string | null
          debate_paused: boolean | null
          debate_started_at: string | null
          description: string | null
          host_password_hash: string
          id: string
          is_active: boolean
          speaker_time_seconds: number | null
          speaking_mode: Database["public"]["Enums"]["speaking_mode"]
          speaking_request_approval_required: boolean
          timer_enabled: boolean | null
          title: string
          total_debate_time_minutes: number | null
          warning_threshold_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          actual_debate_start_time?: string | null
          created_at?: string
          debate_accumulated_pause?: number | null
          debate_pause_time?: string | null
          debate_paused?: boolean | null
          debate_started_at?: string | null
          description?: string | null
          host_password_hash: string
          id?: string
          is_active?: boolean
          speaker_time_seconds?: number | null
          speaking_mode?: Database["public"]["Enums"]["speaking_mode"]
          speaking_request_approval_required?: boolean
          timer_enabled?: boolean | null
          title: string
          total_debate_time_minutes?: number | null
          warning_threshold_seconds?: number | null
        }
        Update: {
          actual_debate_start_time?: string | null
          created_at?: string
          debate_accumulated_pause?: number | null
          debate_pause_time?: string | null
          debate_paused?: boolean | null
          debate_started_at?: string | null
          description?: string | null
          host_password_hash?: string
          id?: string
          is_active?: boolean
          speaker_time_seconds?: number | null
          speaking_mode?: Database["public"]["Enums"]["speaking_mode"]
          speaking_request_approval_required?: boolean
          timer_enabled?: boolean | null
          title?: string
          total_debate_time_minutes?: number | null
          warning_threshold_seconds?: number | null
        }
        Relationships: []
      }
      join_requests: {
        Row: {
          created_at: string
          event_id: string
          gender: Database["public"]["Enums"]["gender_type"]
          id: string
          name: string
          status: Database["public"]["Enums"]["request_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          gender: Database["public"]["Enums"]["gender_type"]
          id?: string
          name: string
          status?: Database["public"]["Enums"]["request_status"]
        }
        Update: {
          created_at?: string
          event_id?: string
          gender?: Database["public"]["Enums"]["gender_type"]
          id?: string
          name?: string
          status?: Database["public"]["Enums"]["request_status"]
        }
        Relationships: [
          {
            foreignKeyName: "join_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "join_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_notes: {
        Row: {
          content: string | null
          event_id: string
          id: string
          participant_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          event_id: string
          id?: string
          participant_id: string
          updated_at?: string | null
        }
        Update: {
          content?: string | null
          event_id?: string
          id?: string
          participant_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "participant_notes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_notes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_notes_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_sessions: {
        Row: {
          created_at: string
          event_id: string
          expires_at: string
          id: string
          participant_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          expires_at?: string
          id?: string
          participant_id: string
          token?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          expires_at?: string
          id?: string
          participant_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_sessions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_sessions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_sessions_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      participants: {
        Row: {
          created_at: string
          event_id: string
          gender: Database["public"]["Enums"]["gender_type"]
          id: string
          name: string
          passphrase_hash: string | null
          role: Database["public"]["Enums"]["participant_role"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          gender: Database["public"]["Enums"]["gender_type"]
          id?: string
          name: string
          passphrase_hash?: string | null
          role?: Database["public"]["Enums"]["participant_role"]
        }
        Update: {
          created_at?: string
          event_id?: string
          gender?: Database["public"]["Enums"]["gender_type"]
          id?: string
          name?: string
          passphrase_hash?: string | null
          role?: Database["public"]["Enums"]["participant_role"]
        }
        Relationships: [
          {
            foreignKeyName: "participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_entries: {
        Row: {
          created_at: string
          event_id: string
          has_spoken: boolean
          id: string
          is_speaking: boolean
          participant_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          has_spoken?: boolean
          id?: string
          is_speaking?: boolean
          participant_id: string
          position: number
        }
        Update: {
          created_at?: string
          event_id?: string
          has_spoken?: boolean
          id?: string
          is_speaking?: boolean
          participant_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "queue_entries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      speaker_archive: {
        Row: {
          created_at: string
          event_id: string
          id: string
          participant_id: string
          spoke_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          participant_id: string
          spoke_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          participant_id?: string
          spoke_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "speaker_archive_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaker_archive_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaker_archive_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      speaker_timers: {
        Row: {
          created_at: string
          elapsed_seconds: number
          event_id: string
          id: string
          is_active: boolean
          participant_id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          elapsed_seconds?: number
          event_id: string
          id?: string
          is_active?: boolean
          participant_id: string
          started_at?: string
        }
        Update: {
          created_at?: string
          elapsed_seconds?: number
          event_id?: string
          id?: string
          is_active?: boolean
          participant_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "speaker_timers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaker_timers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaker_timers_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      speaking_requests: {
        Row: {
          created_at: string
          event_id: string
          id: string
          participant_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          participant_id: string
          status?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          participant_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "speaking_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaking_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaking_requests_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string | null
          id: string
          is_super_admin: boolean
          role: Database["public"]["Enums"]["app_role"]
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          id?: string
          is_super_admin?: boolean
          role: Database["public"]["Enums"]["app_role"]
          status?: string
          user_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          id?: string
          is_super_admin?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      events_public: {
        Row: {
          actual_debate_start_time: string | null
          created_at: string | null
          debate_accumulated_pause: number | null
          debate_pause_time: string | null
          debate_paused: boolean | null
          debate_started_at: string | null
          description: string | null
          id: string | null
          is_active: boolean | null
          speaker_time_seconds: number | null
          speaking_mode: Database["public"]["Enums"]["speaking_mode"] | null
          speaking_request_approval_required: boolean | null
          timer_enabled: boolean | null
          title: string | null
          total_debate_time_minutes: number | null
          warning_threshold_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          actual_debate_start_time?: string | null
          created_at?: string | null
          debate_accumulated_pause?: number | null
          debate_pause_time?: string | null
          debate_paused?: boolean | null
          debate_started_at?: string | null
          description?: string | null
          id?: string | null
          is_active?: boolean | null
          speaker_time_seconds?: number | null
          speaking_mode?: Database["public"]["Enums"]["speaking_mode"] | null
          speaking_request_approval_required?: boolean | null
          timer_enabled?: boolean | null
          title?: string | null
          total_debate_time_minutes?: number | null
          warning_threshold_seconds?: number | null
        }
        Update: {
          actual_debate_start_time?: string | null
          created_at?: string | null
          debate_accumulated_pause?: number | null
          debate_pause_time?: string | null
          debate_paused?: boolean | null
          debate_started_at?: string | null
          description?: string | null
          id?: string | null
          is_active?: boolean | null
          speaker_time_seconds?: number | null
          speaking_mode?: Database["public"]["Enums"]["speaking_mode"] | null
          speaking_request_approval_required?: boolean | null
          timer_enabled?: boolean | null
          title?: string | null
          total_debate_time_minutes?: number | null
          warning_threshold_seconds?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      add_to_queue: {
        Args: {
          p_event_id: string
          p_participant_id: string
          p_session_token: string
        }
        Returns: string
      }
      archive_speaker: {
        Args: {
          p_event_id: string
          p_participant_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      authenticate_participant: {
        Args: { p_event_id: string; p_name: string; p_passphrase: string }
        Returns: Json
      }
      cancel_my_speaking_request: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      create_event_secure: {
        Args: {
          p_description: string
          p_host_password: string
          p_speaking_mode?: Database["public"]["Enums"]["speaking_mode"]
          p_title: string
        }
        Returns: string
      }
      delete_archive_entry: {
        Args: {
          p_entry_id: string
          p_event_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      delete_event_secure: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      delete_participant: {
        Args: {
          p_event_id: string
          p_participant_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      delete_queue_entry: {
        Args: {
          p_entry_id: string
          p_event_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      delete_speaking_request: {
        Args: {
          p_event_id: string
          p_request_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      finish_own_turn: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      get_event_active_timer: {
        Args: { p_event_id: string }
        Returns: {
          elapsed_seconds: number
          id: string
          is_active: boolean
          participant_id: string
          started_at: string
        }[]
      }
      get_event_archive: {
        Args: { p_event_id: string }
        Returns: {
          id: string
          participant_gender: Database["public"]["Enums"]["gender_type"]
          participant_id: string
          participant_name: string
          spoke_at: string
        }[]
      }
      get_event_participants: {
        Args: { p_event_id: string }
        Returns: {
          created_at: string
          event_id: string
          gender: Database["public"]["Enums"]["gender_type"]
          id: string
          name: string
          role: Database["public"]["Enums"]["participant_role"]
        }[]
      }
      get_event_queue: {
        Args: { p_event_id: string }
        Returns: {
          created_at: string
          has_spoken: boolean
          id: string
          is_speaking: boolean
          participant_gender: Database["public"]["Enums"]["gender_type"]
          participant_id: string
          participant_name: string
          position: number
        }[]
      }
      get_event_speaking_requests: {
        Args: { p_event_id: string }
        Returns: {
          created_at: string
          id: string
          participant_gender: Database["public"]["Enums"]["gender_type"]
          participant_id: string
          participant_name: string
        }[]
      }
      get_my_notes: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: {
          content: string
          id: string
          updated_at: string
        }[]
      }
      has_approved_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      join_event_as_host: {
        Args: {
          p_event_id: string
          p_gender: Database["public"]["Enums"]["gender_type"]
          p_name: string
          p_passphrase?: string
          p_password: string
        }
        Returns: Json
      }
      join_event_as_speaker: {
        Args: {
          p_event_id: string
          p_gender: Database["public"]["Enums"]["gender_type"]
          p_name: string
          p_passphrase?: string
        }
        Returns: Json
      }
      promote_self_to_host: {
        Args: {
          p_event_id: string
          p_password: string
          p_session_token: string
        }
        Returns: undefined
      }
      remove_self_from_queue: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      reorder_queue: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      reorder_queue_internal: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      request_to_speak: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      reset_event_timers: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      reset_participant_passphrase: {
        Args: {
          p_event_id: string
          p_new_passphrase: string
          p_participant_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      save_my_notes: {
        Args: { p_content: string; p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      set_queue_positions: {
        Args: {
          p_entry_ids: string[]
          p_event_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      start_debate_timer: {
        Args: { p_event_id: string; p_session_token: string }
        Returns: undefined
      }
      start_speaker_timer: {
        Args: {
          p_event_id: string
          p_participant_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      stop_speaker_timers: {
        Args: {
          p_event_id: string
          p_participant_id?: string
          p_session_token: string
        }
        Returns: undefined
      }
      update_debate_timer_state: {
        Args: {
          p_actual_debate_start_time?: string
          p_debate_accumulated_pause?: number
          p_debate_pause_time?: string
          p_debate_paused?: boolean
          p_debate_started_at?: string
          p_event_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      update_event_timer_config: {
        Args: {
          p_event_id: string
          p_session_token: string
          p_speaker_time_seconds: number
          p_timer_enabled: boolean
          p_total_debate_time_minutes: number
          p_warning_threshold_seconds: number
        }
        Returns: undefined
      }
      update_queue_entry_speaking: {
        Args: {
          p_entry_id: string
          p_event_id: string
          p_is_speaking: boolean
          p_session_token: string
        }
        Returns: undefined
      }
      update_speaking_request_approval: {
        Args: {
          p_approval_required: boolean
          p_event_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      verify_host: {
        Args: { p_event_id: string; p_participant_id: string }
        Returns: boolean
      }
      verify_host_by_token: {
        Args: { p_event_id: string; p_token: string }
        Returns: boolean
      }
      verify_session_token: {
        Args: { p_event_id: string; p_token: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "user"
      gender_type: "male" | "flinta"
      participant_role: "host" | "speaker"
      request_status: "pending" | "approved" | "rejected"
      speaking_mode: "normal" | "doppel" | "einfach"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      gender_type: ["male", "flinta"],
      participant_role: ["host", "speaker"],
      request_status: ["pending", "approved", "rejected"],
      speaking_mode: ["normal", "doppel", "einfach"],
    },
  },
} as const
