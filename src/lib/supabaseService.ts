import { supabase, isSupabaseConfigured } from './supabase';
import {
  User,
  Appointment,
  AccessPin,
  InterventionVideo,
  BlogArticle,
  SystemNotification,
  WordMoment
} from '../types';

// Convert DB snake_case to frontend camelCase & vice-versa
export const DELETED_APPOINTMENT_MARKER = '[RMC_DELETED]';

export function isDeletedAppointmentNote(notes?: string | null): boolean {
  return typeof notes === 'string' && notes.startsWith(DELETED_APPOINTMENT_MARKER);
}

async function deleteRowById(table: string, id: string): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { success: true };
  try {
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) {
      const msg = `${error.code ? `[${error.code}] ` : ''}${error.message}`;
      console.error(`Supabase delete from ${table} error:`, error);
      return { success: false, error: msg };
    }

    // Verify deletion actually removed the row (PostgREST returns error:null when RLS silently blocks DELETE)
    const { data: remaining, error: verifyError } = await supabase
      .from(table)
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (verifyError) {
      const msg = `${verifyError.code ? `[${verifyError.code}] ` : ''}${verifyError.message}`;
      return { success: false, error: msg };
    }

    if (remaining) {
      return {
        success: false,
        error: `Database RLS policy blocked deleting row "${id}" from ${table}.`
      };
    }

    return { success: true };
  } catch (e: any) {
    console.warn(`Supabase delete from ${table} error:`, e);
    return { success: false, error: e?.message || `Failed deleting from ${table}` };
  }
}

export const dbService = {
  // ===============================
  // AUTH & USER PROFILES
  // ===============================
  async getProfiles(): Promise<User[] | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, name, phone, role, avatar, created_at')
        .order('created_at', { ascending: false });

      if (error || !data) {
        if (error) console.warn('Supabase getProfiles error:', error);
        return null;
      }

      return data.map((item) => ({
        id: item.id,
        email: item.email,
        name: item.name,
        phone: item.phone || '',
        role: item.role || 'patient',
        avatar: item.avatar || undefined,
        createdAt: item.created_at || new Date().toISOString()
      }));
    } catch (e) {
      console.warn('Supabase getProfiles error:', e);
      return null;
    }
  },

  async getProfile(userId: string): Promise<User | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (error || !data) return null;

      return {
        id: data.id,
        email: data.email,
        name: data.name,
        phone: data.phone || '',
        role: data.role || 'patient',
        avatar: data.avatar || undefined,
        unlockedVideoIds: data.unlocked_video_ids || [],
        createdAt: data.created_at
      };
    } catch (e) {
      console.warn('Supabase getProfile error:', e);
      return null;
    }
  },

  async updateProfile(userId: string, updates: Partial<User>): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const payload: Record<string, any> = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.phone !== undefined) payload.phone = updates.phone;
      if (updates.role !== undefined) payload.role = updates.role;
      if (updates.avatar !== undefined) payload.avatar = updates.avatar;
      if (updates.unlockedVideoIds !== undefined) {
        payload.unlocked_video_ids = updates.unlockedVideoIds;
      }

      const { error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', userId);

      return !error;
    } catch (e) {
      console.warn('Supabase updateProfile error:', e);
      return false;
    }
  },

  // ===============================
  // APPOINTMENTS
  // ===============================
  async getAppointmentsWithStatus(): Promise<{ data: Appointment[] | null; error?: string }> {
    if (!isSupabaseConfigured) return { data: null, error: 'Supabase not configured' };
    try {
      const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .order('created_at', { ascending: false });

      if (error || !data) {
        const msg = error ? `${error.code ? `[${error.code}] ` : ''}${error.message}` : 'No data returned';
        if (error) console.error('Supabase getAppointments error:', error);
        return { data: null, error: msg };
      }

      return {
        data: data
          .filter((item) => !isDeletedAppointmentNote(item.notes))
          .map((item) => ({
            id: item.id,
            patientId: item.patient_id || 'guest',
            patientName: item.patient_name || 'Patient',
            patientPhone: item.patient_phone || '',
            patientEmail: item.patient_email || '',
            service: item.service || 'Psychotherapy',
            treatmentArea: item.treatment_area || undefined,
            type: item.type || 'offline',
            date: item.date || '',
            timeSlot: item.time_slot || '',
            status: item.status || 'confirmed',
            notes: item.notes || '',
            createdAt: item.created_at || new Date().toISOString()
          }))
      };
    } catch (e: any) {
      console.warn('Supabase getAppointments error:', e);
      return { data: null, error: e?.message || 'Failed loading appointments from Supabase' };
    }
  },

  async getAppointments(): Promise<Appointment[] | null> {
    const res = await this.getAppointmentsWithStatus();
    return res.data;
  },

  async createAppointmentDetailed(apt: Appointment): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase not configured' };

    const candidate: Record<string, any> = {
      id: apt.id,
      patient_id: apt.patientId || 'guest',
      patient_name: apt.patientName || 'Patient',
      patient_phone: apt.patientPhone || '',
      patient_email: apt.patientEmail || 'patient@realitymindclinic.com',
      service: apt.service || 'Psychotherapy',
      treatment_area: apt.treatmentArea || apt.service || 'General Consultation',
      type: apt.type || 'offline',
      date: apt.date,
      time_slot: apt.timeSlot,
      status: apt.status || 'confirmed',
      notes: apt.notes || '',
      created_at: apt.createdAt || new Date().toISOString()
    };

    let lastError = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const { error } = await supabase.from('appointments').insert({ ...candidate });
        if (!error) return { success: true };

        // 23505 = unique_violation (appointment already exists in Supabase)
        if (error.code === '23505') return { success: true };

        lastError = `${error.code ? `[${error.code}] ` : ''}${error.message}`;
        const lowerMsg = (error.message || '').toLowerCase();

        // Adapt automatically to UUID / FK / missing-column differences on legacy tables
        if ((error.code === '22P02' || error.code === '23503' || lowerMsg.includes('uuid')) && candidate.patient_id !== null) {
          candidate.patient_id = null;
          continue;
        }

        const missingColMatch = error.message?.match(/Could not find the '([^']+)' column/i) ||
          error.message?.match(/column "([^"]+)" of relation "appointments" does not exist/i);
        if (missingColMatch && missingColMatch[1] && missingColMatch[1] in candidate) {
          delete candidate[missingColMatch[1]];
          continue;
        }

        console.error('Supabase createAppointment error:', error);
        return { success: false, error: lastError };
      } catch (e: any) {
        lastError = e?.message || 'Network or unexpected Supabase error';
        console.warn('Supabase createAppointment exception:', e);
        return { success: false, error: lastError };
      }
    }

    return { success: false, error: lastError || 'Failed inserting appointment into Supabase' };
  },

  async createAppointment(apt: Appointment): Promise<boolean> {
    const res = await this.createAppointmentDetailed(apt);
    return res.success;
  },

  async updateAppointmentStatus(id: string, status: Appointment['status']): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const { error } = await supabase
        .from('appointments')
        .update({ status })
        .eq('id', id);

      if (error) console.error('Supabase updateAppointmentStatus error:', error);
      return !error;
    } catch (e) {
      console.warn('Supabase updateAppointmentStatus error:', e);
      return false;
    }
  },

  async deleteAppointmentDetailed(id: string): Promise<{ success: boolean; error?: string }> {
    const hardRes = await deleteRowById('appointments', id);
    if (hardRes.success) return { success: true };

    // Fallback when Postgres RLS permits UPDATE (e.g. legacy appointments schema without FOR DELETE policy):
    // persist DELETED_APPOINTMENT_MARKER in Postgres and read back to confirm it actually persisted.
    if (isSupabaseConfigured) {
      const payloads: Record<string, any>[] = [
        { status: 'cancelled', notes: DELETED_APPOINTMENT_MARKER },
        { notes: DELETED_APPOINTMENT_MARKER }
      ];
      for (const payload of payloads) {
        try {
          const { error: softErr } = await supabase
            .from('appointments')
            .update(payload)
            .eq('id', id);

          if (!softErr) {
            const { data: verifyRow, error: verifyErr } = await supabase
              .from('appointments')
              .select('id, notes')
              .eq('id', id)
              .maybeSingle();

            if (!verifyErr && (!verifyRow || isDeletedAppointmentNote(verifyRow.notes))) {
              return { success: true };
            }
          }
        } catch (e) {
          console.warn('Supabase soft-delete fallback failed:', e);
        }
      }
    }

    return hardRes;
  },

  async deleteAppointment(id: string): Promise<boolean> {
    const res = await this.deleteAppointmentDetailed(id);
    return res.success;
  },

  // ===============================
  // ACCESS PINS
  // ===============================
  async getPins(): Promise<AccessPin[] | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('access_pins')
        .select('*')
        .order('created_at', { ascending: false });

      if (error || !data) return null;

      return data.map((item) => ({
        id: item.id,
        code: item.code,
        patientId: item.patient_id,
        patientName: item.patient_name,
        assignedVideoIds: item.assigned_video_ids || [],
        createdAt: item.created_at,
        expiresAt: item.expires_at,
        status: item.status,
        issuedBy: item.issued_by,
        notes: item.notes
      }));
    } catch (e) {
      console.warn('Supabase getPins error:', e);
      return null;
    }
  },

  async getPinByCode(code: string): Promise<AccessPin | null> {
    if (!isSupabaseConfigured || !code.trim()) return null;
    try {
      const { data, error } = await supabase
        .from('access_pins')
        .select('*')
        .ilike('code', code.trim())
        .maybeSingle();

      if (error || !data) return null;

      return {
        id: data.id,
        code: data.code,
        patientId: data.patient_id,
        patientName: data.patient_name,
        assignedVideoIds: data.assigned_video_ids || [],
        createdAt: data.created_at,
        expiresAt: data.expires_at,
        status: data.status,
        issuedBy: data.issued_by,
        notes: data.notes
      };
    } catch (e) {
      console.warn('Supabase getPinByCode error:', e);
      return null;
    }
  },

  async createPinDetailed(pin: AccessPin): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase not configured' };
    try {
      const { error } = await supabase.from('access_pins').upsert({
        id: pin.id,
        code: pin.code,
        patient_id: pin.patientId,
        patient_name: pin.patientName,
        assigned_video_ids: pin.assignedVideoIds.slice(0, 1),
        created_at: pin.createdAt,
        expires_at: pin.expiresAt,
        status: pin.status,
        issued_by: pin.issuedBy,
        notes: pin.notes
      });

      if (error) {
        const msg = `${error.code ? `[${error.code}] ` : ''}${error.message}`;
        console.error('Supabase createPin error:', error);
        return { success: false, error: msg };
      }

      return { success: true };
    } catch (e: any) {
      console.warn('Supabase createPin error:', e);
      return { success: false, error: e?.message || 'Unknown error' };
    }
  },

  async createPin(pin: AccessPin): Promise<boolean> {
    const res = await this.createPinDetailed(pin);
    return res.success;
  },

  async updatePinStatus(id: string, status: 'active' | 'expired' | 'revoked'): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const { error } = await supabase
        .from('access_pins')
        .update({ status })
        .eq('id', id);

      return !error;
    } catch (e) {
      console.warn('Supabase updatePinStatus error:', e);
      return false;
    }
  },

  async deletePinDetailed(id: string): Promise<{ success: boolean; error?: string }> {
    return deleteRowById('access_pins', id);
  },

  async deletePin(id: string): Promise<boolean> {
    const res = await this.deletePinDetailed(id);
    return res.success;
  },

  // ===============================
  // INTERVENTIONS (VIDEOS & GUIDES)
  // ===============================
  async getInterventions(): Promise<InterventionVideo[] | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('interventions')
        .select('*')
        .order('created_at', { ascending: false });

      if (error || !data) return null;

      return data.map((item) => ({
        id: item.id,
        title: item.title,
        resourceKind: item.resource_kind || 'intervention',
        isRestricted:
          item.is_restricted !== null && item.is_restricted !== undefined
            ? Boolean(item.is_restricted)
            : item.resource_kind !== 'educational',
        typicallyAssignedFor: item.typically_assigned_for,
        treatmentArea: item.treatment_area,
        category: item.category || 'Clinical Guidance',
        duration: item.duration || '10 mins',
        description: item.description || '',
        clinicalRationale: item.clinical_rationale,
        tags: item.tags || [],
        type: item.type || 'video',
        thumbnailUrl: item.thumbnail_url || 'https://images.unsplash.com/photo-1506126613408-eca07ce68773',
        videoUrl: item.video_url,
        interactiveType: item.interactive_type,
        keySteps: item.key_steps || [],
        whatItIs: item.what_it_is,
        whyUsed: item.why_used,
        howToPerform: item.how_to_perform,
        commonMistakes: item.common_mistakes,
        whatYouMightExperience: item.what_you_might_experience,
        questionsDoubts: item.questions_doubts,
        howAndWhenToPractise: item.how_and_when_to_practise
      }));
    } catch (e) {
      console.warn('Supabase getInterventions error:', e);
      return null;
    }
  },

  async createIntervention(video: InterventionVideo): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const { error } = await supabase.from('interventions').upsert({
        id: video.id,
        title: video.title,
        resource_kind: video.resourceKind || 'intervention',
        is_restricted:
          video.isRestricted !== undefined
            ? Boolean(video.isRestricted)
            : video.resourceKind !== 'educational',
        typically_assigned_for: video.typicallyAssignedFor,
        treatment_area: video.treatmentArea,
        category: video.category || 'Clinical Guidance',
        duration: video.duration || '10 mins',
        description: video.description || '',
        clinical_rationale: video.clinicalRationale,
        tags: video.tags || [],
        type: video.type || 'video',
        thumbnail_url: video.thumbnailUrl || 'https://images.unsplash.com/photo-1506126613408-eca07ce68773',
        video_url: video.videoUrl,
        interactive_type: video.interactiveType,
        key_steps: video.keySteps || [],
        what_it_is: video.whatItIs,
        why_used: video.whyUsed,
        how_to_perform: video.howToPerform,
        common_mistakes: video.commonMistakes,
        what_you_might_experience: video.whatYouMightExperience,
        questions_doubts: video.questionsDoubts,
        how_and_when_to_practise: video.howAndWhenToPractise
      });

      if (error) {
        console.error('Supabase createIntervention database error:', error);
        return false;
      }

      return true;
    } catch (e) {
      console.warn('Supabase createIntervention error:', e);
      return false;
    }
  },

  async updateIntervention(id: string, updates: Partial<InterventionVideo>): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const payload: Record<string, any> = {};
      if (updates.title !== undefined) payload.title = updates.title;
      if (updates.description !== undefined) payload.description = updates.description;
      if (updates.category !== undefined) payload.category = updates.category;
      if (updates.duration !== undefined) payload.duration = updates.duration;
      if (updates.isRestricted !== undefined) payload.is_restricted = updates.isRestricted;
      if (updates.thumbnailUrl !== undefined) payload.thumbnail_url = updates.thumbnailUrl;
      if (updates.videoUrl !== undefined) payload.video_url = updates.videoUrl;

      const { error } = await supabase
        .from('interventions')
        .update(payload)
        .eq('id', id);

      return !error;
    } catch (e) {
      console.warn('Supabase updateIntervention error:', e);
      return false;
    }
  },

  async deleteInterventionDetailed(id: string): Promise<{ success: boolean; error?: string }> {
    return deleteRowById('interventions', id);
  },

  async deleteIntervention(id: string): Promise<boolean> {
    const res = await this.deleteInterventionDetailed(id);
    return res.success;
  },

  // ===============================
  // ARTICLES
  // ===============================
  async getArticles(): Promise<BlogArticle[] | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from('articles')
        .select('*')
        .neq('category', 'Words & Moments')
        .order('created_at', { ascending: false });

      if (error || !data) return null;

      return data.map((item) => ({
        id: item.id,
        title: item.title,
        subtitle: item.subtitle,
        category: item.category,
        readTime: item.read_time,
        publishedDate: item.published_date,
        author: item.author,
        coverImage: item.cover_image,
        summary: item.summary,
        sections: item.sections || [],
        keyTakeaways: item.key_takeaways || []
      }));
    } catch (e) {
      console.warn('Supabase getArticles error:', e);
      return null;
    }
  },

  async createArticle(art: BlogArticle): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const { error } = await supabase.from('articles').insert({
        id: art.id,
        title: art.title,
        subtitle: art.subtitle,
        category: art.category,
        read_time: art.readTime,
        published_date: art.publishedDate,
        author: art.author,
        cover_image: art.coverImage,
        summary: art.summary,
        sections: art.sections,
        key_takeaways: art.keyTakeaways
      });

      return !error;
    } catch (e) {
      console.warn('Supabase createArticle error:', e);
      return false;
    }
  },

  async deleteArticleDetailed(id: string): Promise<{ success: boolean; error?: string }> {
    return deleteRowById('articles', id);
  },

  async deleteArticle(id: string): Promise<boolean> {
    const res = await this.deleteArticleDetailed(id);
    return res.success;
  },

  // ===============================
  // NOTIFICATIONS
  // ===============================
  async getNotificationsWithStatus(userId?: string): Promise<{ data: SystemNotification[] | null; error?: string }> {
    if (!isSupabaseConfigured) return { data: null, error: 'Supabase not configured' };
    try {
      let query = supabase.from('notifications').select('*').order('created_at', { ascending: false });
      if (userId) {
        query = query.or(`user_id.eq.${userId},user_id.eq.all`);
      }
      const { data, error } = await query;
      if (error || !data) {
        const msg = error ? `${error.code ? `[${error.code}] ` : ''}${error.message}` : 'No data returned';
        if (error) console.warn('Supabase getNotifications error:', error);
        return { data: null, error: msg };
      }

      return {
        data: data.map((item) => ({
          id: item.id,
          userId: item.user_id,
          title: item.title,
          message: item.message,
          date: item.date,
          read: Boolean(item.read),
          type: item.type || 'system'
        }))
      };
    } catch (e: any) {
      console.warn('Supabase getNotifications error:', e);
      return { data: null, error: e?.message || 'Failed loading notifications from Supabase' };
    }
  },

  async getNotifications(userId?: string): Promise<SystemNotification[] | null> {
    const res = await this.getNotificationsWithStatus(userId);
    return res.data;
  },

  async createNotificationDetailed(notif: SystemNotification): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase not configured' };
    const candidate: Record<string, any> = {
      id: notif.id,
      user_id: notif.userId || 'all',
      title: notif.title,
      message: notif.message,
      date: notif.date || 'Just now',
      read: Boolean(notif.read),
      type: notif.type || 'system'
    };

    let lastError = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const { error } = await supabase.from('notifications').insert({ ...candidate });
        if (!error) return { success: true };
        if (error.code === '23505') return { success: true };

        lastError = `${error.code ? `[${error.code}] ` : ''}${error.message}`;
        const missingColMatch =
          error.message?.match(/Could not find the '([^']+)' column/i) ||
          error.message?.match(/column "([^"]+)" of relation "notifications" does not exist/i);
        if (missingColMatch && missingColMatch[1] && missingColMatch[1] in candidate) {
          delete candidate[missingColMatch[1]];
          continue;
        }

        console.warn('Supabase createNotification error:', error);
        return { success: false, error: lastError };
      } catch (e: any) {
        lastError = e?.message || 'Network or unexpected Supabase error';
        console.warn('Supabase createNotification exception:', e);
        return { success: false, error: lastError };
      }
    }

    return { success: false, error: lastError || 'Failed saving notification' };
  },

  async createNotification(notif: SystemNotification): Promise<boolean> {
    const res = await this.createNotificationDetailed(notif);
    return res.success;
  },

  async markNotificationRead(id: string): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('id', id);

      return !error;
    } catch (e) {
      console.warn('Supabase markNotificationRead error:', e);
      return false;
    }
  },

  async markAllNotificationsRead(ids: string[]): Promise<boolean> {
    if (!isSupabaseConfigured || ids.length === 0) return false;
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .in('id', ids);

      return !error;
    } catch (e) {
      console.warn('Supabase markAllNotificationsRead error:', e);
      return false;
    }
  },

  async deleteNotificationsDetailed(ids: string[]): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || ids.length === 0) return { success: true };
    try {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .in('id', ids);

      if (error) {
        const msg = `${error.code ? `[${error.code}] ` : ''}${error.message}`;
        console.warn('Supabase deleteNotifications error:', error);
        return { success: false, error: msg };
      }
      return { success: true };
    } catch (e: any) {
      console.warn('Supabase deleteNotifications error:', e);
      return { success: false, error: e?.message || 'Failed deleting notifications' };
    }
  },

  async deleteNotifications(ids: string[]): Promise<boolean> {
    const res = await this.deleteNotificationsDetailed(ids);
    return res.success;
  },

  // ===============================
  // WORDS AND MOMENTS
  // ===============================
  async getMoments(): Promise<WordMoment[] | null> {
    if (!isSupabaseConfigured) return null;
    try {
      // 1. Try dedicated moments table first
      const { data, error } = await supabase
        .from('moments')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        return data.map((item) => ({
          id: item.id,
          imageUrl: item.image_url,
          caption: item.caption,
          date: item.date,
          title: item.title,
          createdAt: item.created_at
        }));
      }

      // 2. Seamless fallback to articles table if moments table is not yet migrated in Supabase
      const { data: artData, error: artError } = await supabase
        .from('articles')
        .select('*')
        .eq('category', 'Words & Moments')
        .order('created_at', { ascending: false });

      if (artError || !artData) return null;

      return artData.map((item) => ({
        id: item.id,
        imageUrl: item.cover_image,
        caption: item.summary,
        date: item.published_date,
        title: item.title,
        createdAt: item.created_at
      }));
    } catch (e) {
      console.warn('Supabase getMoments error:', e);
      return null;
    }
  },

  async createMoment(moment: WordMoment): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    try {
      // 1. Try dedicated moments table first
      const { error } = await supabase.from('moments').upsert({
        id: moment.id,
        image_url: moment.imageUrl,
        caption: moment.caption,
        date: moment.date,
        title: moment.title || '',
        created_at: moment.createdAt || new Date().toISOString()
      });

      if (!error) return true;

      // 2. Seamless fallback to articles table if moments table is not yet created in Supabase
      const { error: artError } = await supabase.from('articles').upsert({
        id: moment.id,
        title: moment.title || 'Client Artwork & Gratitude',
        subtitle: moment.caption,
        category: 'Words & Moments',
        read_time: moment.date,
        published_date: moment.date,
        author: 'Yehya Hassan',
        cover_image: moment.imageUrl,
        summary: moment.caption,
        sections: [],
        key_takeaways: []
      });

      if (artError) {
        console.error('Supabase fallback createMoment error:', artError);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase createMoment error:', e);
      return false;
    }
  },

  async deleteMomentDetailed(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured) return { success: true };
    const [momRes, artRes] = await Promise.all([
      deleteRowById('moments', id),
      deleteRowById('articles', id)
    ]);

    const momMissing = Boolean(momRes.error && (momRes.error.includes('PGRST205') || momRes.error.includes('42P01')));
    if (!momRes.success && !momMissing) {
      return { success: false, error: momRes.error };
    }
    if (!artRes.success) {
      return { success: false, error: artRes.error };
    }
    return { success: true };
  },

  async deleteMoment(id: string): Promise<boolean> {
    const res = await this.deleteMomentDetailed(id);
    return res.success;
  }
};
