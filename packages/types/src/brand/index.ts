export interface BrandDTO {
  id: string
  seller_id: string
  name: string
  handle: string
  logo_url: string | null
  description: string | null
  is_featured: boolean
  rank: number
  is_active: boolean
  metadata: Record<string, unknown> | null
  created_at: Date | string
  updated_at: Date | string
  deleted_at: Date | string | null
}

export interface CreateBrandDTO {
  seller_id: string
  name: string
  handle?: string
  logo_url?: string | null
  description?: string | null
  is_featured?: boolean
  rank?: number
  is_active?: boolean
  metadata?: Record<string, unknown> | null
}

export interface UpdateBrandDTO {
  id: string
  name?: string
  handle?: string
  logo_url?: string | null
  description?: string | null
  is_featured?: boolean
  rank?: number
  is_active?: boolean
  metadata?: Record<string, unknown> | null
}
