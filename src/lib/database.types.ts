// Generated from the Supabase schema (project schools-of-branding). Regenerate after migrations.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type BookingRow = {
  admin_note: string | null
  amount_lkr: number
  checked_in_at: string | null
  confirmed_at: string | null
  created_at: string
  id: string
  payhere_order_id: string | null
  payhere_payment_id: string | null
  payment_method: Database["public"]["Enums"]["payment_method"]
  programme_id: string
  refund_status: "due" | "refunded" | null
  refunded_at: string | null
  reviewed_by: string | null
  slip_path: string | null
  status: Database["public"]["Enums"]["booking_status"]
  ticket_code: string | null
  ticket_emailed_at: string | null
  user_id: string
}

type ContactMessageRow = {
  created_at: string
  email: string
  handled_at: string | null
  handled_by: string | null
  id: string
  message: string
  name: string
  phone: string | null
  topic: string | null
  user_id: string | null
}

type RegistrationRow = {
  checked_in_at: string | null
  created_at: string
  created_by: string | null
  email: string | null
  full_name: string
  id: string
  notes: string | null
  paid_lkr: number
  pass_code: string
  payment_method: "cash" | "bank_transfer" | "card" | "other" | null
  payment_status: "free" | "paid" | "partial" | "unpaid"
  phone: string
  price_lkr: number
  programme_id: string
  status: "active" | "cancelled"
  updated_at: string
}

type BookingFn = {
  Returns: BookingRow
  SetofOptions: { from: "*"; to: "bookings"; isOneToOne: true; isSetofReturn: false }
}

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      registrations: {
        Row: RegistrationRow
        Insert: Partial<Omit<RegistrationRow, "payment_status">> &
          Pick<RegistrationRow, "full_name" | "phone" | "price_lkr" | "programme_id">
        Update: Partial<Omit<RegistrationRow, "payment_status">>
        Relationships: [
          {
            foreignKeyName: "registrations_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: BookingRow
        Insert: {
          admin_note?: string | null
          amount_lkr?: number
          checked_in_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          id?: string
          payhere_order_id?: string | null
          payhere_payment_id?: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          programme_id: string
          reviewed_by?: string | null
          slip_path?: string | null
          status: Database["public"]["Enums"]["booking_status"]
          ticket_code?: string | null
          ticket_emailed_at?: string | null
          user_id: string
        }
        Update: Partial<BookingRow>
        Relationships: [
          {
            foreignKeyName: "bookings_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: ContactMessageRow
        Insert: {
          email: string
          message: string
          name: string
          phone?: string | null
          topic?: string | null
        }
        Update: { handled_at?: string | null; handled_by?: string | null }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          marketing_opt_in: boolean
          phone: string | null
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          marketing_opt_in?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          marketing_opt_in?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      programme_private: {
        Row: {
          attendee_notes: string | null
          meeting_link: string | null
          programme_id: string
        }
        Insert: {
          attendee_notes?: string | null
          meeting_link?: string | null
          programme_id: string
        }
        Update: {
          attendee_notes?: string | null
          meeting_link?: string | null
          programme_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "programme_private_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: true
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
      programmes: {
        Row: {
          capacity: number | null
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          gallery: string[]
          id: string
          image_url: string | null
          mode: Database["public"]["Enums"]["programme_mode"]
          price_lkr: number
          recap: string | null
          slug: string
          starts_at: string
          status: Database["public"]["Enums"]["programme_status"]
          summary: string | null
          title: string
          updated_at: string
          venue: string | null
        }
        Insert: {
          capacity?: number | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          gallery?: string[]
          id?: string
          image_url?: string | null
          mode?: Database["public"]["Enums"]["programme_mode"]
          price_lkr?: number
          recap?: string | null
          slug: string
          starts_at: string
          status?: Database["public"]["Enums"]["programme_status"]
          summary?: string | null
          title: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          capacity?: number | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          gallery?: string[]
          id?: string
          image_url?: string | null
          mode?: Database["public"]["Enums"]["programme_mode"]
          price_lkr?: number
          recap?: string | null
          slug?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["programme_status"]
          summary?: string | null
          title?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_cancel_booking: BookingFn & { Args: { p_booking_id: string; p_note?: string } }
      admin_mark_refunded: BookingFn & { Args: { p_booking_id: string } }
      approve_booking: BookingFn & { Args: { p_booking_id: string; p_force?: boolean } }
      book_programme: BookingFn & {
        Args: {
          p_method?: Database["public"]["Enums"]["payment_method"]
          p_programme_id: string
        }
      }
      cancel_my_booking: BookingFn & { Args: { p_booking_id: string } }
      check_in_ticket: {
        Args: { p_ticket_code: string }
        Returns: {
          already_checked_in: boolean
          attendee_email: string
          attendee_name: string
          booking_id: string
          checked_in_at: string
          programme_title: string
          starts_at: string
          ticket_code: string
        }[]
      }
      confirm_payhere_payment: BookingFn & {
        Args: { p_amount: number; p_order_id: string; p_payment_id: string }
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      new_ticket_code: { Args: Record<PropertyKey, never>; Returns: string }
      programme_availability: {
        Args: Record<PropertyKey, never>
        Returns: {
          capacity: number
          programme_id: string
          seats_left: number
          seats_taken: number
        }[]
      }
      reject_booking: BookingFn & { Args: { p_booking_id: string; p_note?: string } }
      seats_taken: { Args: { p_programme_id: string }; Returns: number }
      set_user_role: {
        Args: {
          p_email: string
          p_role: Database["public"]["Enums"]["app_role"]
        }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
        SetofOptions: { from: "*"; to: "profiles"; isOneToOne: true; isSetofReturn: false }
      }
      submit_bank_slip: BookingFn & { Args: { p_booking_id: string; p_slip_path: string } }
      verify_webhook_secret: { Args: { p_secret: string }; Returns: boolean }
    }
    Enums: {
      app_role: "member" | "admin"
      booking_status:
        | "pending_payment"
        | "pending_approval"
        | "confirmed"
        | "rejected"
        | "cancelled"
      payment_method: "free" | "payhere" | "bank_transfer"
      programme_mode: "online" | "in_person" | "hybrid"
      programme_status: "draft" | "published" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
