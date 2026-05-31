export interface Database {
  public: {
    Tables: {
      projects: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          scene_data: Record<string, unknown> | null;
          thumbnail_url: string | null;
          share_slug: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          name: string;
          scene_data?: Record<string, unknown> | null;
          thumbnail_url?: string | null;
          share_slug?: string | null;
        };
        Update: {
          name?: string;
          scene_data?: Record<string, unknown> | null;
          thumbnail_url?: string | null;
          share_slug?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
