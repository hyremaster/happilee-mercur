import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IInventoryService, IOrderModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { addSellerMemberWorkflow } from "@mercurjs/core/workflows"
import { MercurModules, SellerRole } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"

jest.setTimeout(180000)

type Headers = { headers: Record<string, string> }
type Response = { status: number; data: Record<string, any> }
type Create = (data: Record<string, unknown>) => Promise<unknown>

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api }) => {
    describe("Vendor - inventory overview", () => {
      let container: MedusaContainer
      let owner: Headers
      let sellerId: string
      let branchA: string
      let branchB: string
      let items: Record<string, { item: string; variant: string; product: string }>
      let run = 0

      const call = (method: "get" | "post", url: string, headers: Headers, body?: Record<string, unknown>) =>
        (method === "post" ? api.post(url, body ?? {}, headers) : api.get(url, headers)).catch(
          (error: { response: Response }) => error.response
        ) as Promise<Response>
      const list = (query = "", headers = owner) => call("get", `/vendor/inventory-overview${query}`, headers)
      const titles = (res: Response) => (res.data.rows as { title: string }[]).map((r) => r.title)

      const addProduct = async (title: string, stock: [string, number][]) => {
        const sku = `${title.split(" ")[0].toUpperCase()}-${run}`
        const { product } = (
          await call("post", "/vendor/products", owner, {
            status: "published",
            title,
            options: [{ title: "Size", values: ["One"] }],
            variants: [
              { title: "One", sku, options: { Size: "One" }, prices: [{ currency_code: "inr", amount: 90 }], manage_inventory: true },
            ],
          })
        ).data
        const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
          entity: "variant",
          fields: ["inventory_items.inventory_item_id"],
          filters: { id: product.variants[0].id },
        })
        const item = (data[0] as unknown as { inventory_items: { inventory_item_id: string }[] }).inventory_items[0].inventory_item_id
        const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)
        await inventory.updateInventoryItems({ id: item, title })
        if (stock.length) {
          await inventory.createInventoryLevels(
            stock.map(([location_id, stocked_quantity]) => ({ inventory_item_id: item, location_id, stocked_quantity }))
          )
        }
        return { item, variant: product.variants[0].id as string, product: product.id as string }
      }

      beforeEach(async () => {
        container = getContainer()
        const rbac = container.resolve<{ syncRegisteredPolicies(): Promise<void> }>(Modules.RBAC)
        await rbac.syncRegisteredPolicies().catch((error: Error) => {
          if (!/already exists/.test(error.message)) throw error
        })
        run += 1
        const seller = await createSellerUser(container, { email: `io${run}@stock.test`, name: `Stock ${run}` })
        owner = seller.headers
        sellerId = seller.seller.id
        branchA = (await call("post", "/vendor/stock-locations", owner, { name: "A" })).data.stock_location.id
        branchB = (await call("post", "/vendor/stock-locations", owner, { name: "B" })).data.stock_location.id
        items = {
          plenty: await addProduct("Bandage", [[branchA, 10], [branchB, 20]]),
          low: await addProduct("Cotton", [[branchA, 2], [branchB, 20]]),
          out: await addProduct("Drops", [[branchB, 0]]),
          none: await addProduct("Elastic", []),
        }
      })

      it("lists stock per branch with low and out tabs, search and pages", async () => {
        const all = await list()
        expect(all.status).toBe(200)
        expect(titles(all)).toEqual(["Bandage", "Cotton", "Drops", "Elastic"])
        expect(all.data.counts).toEqual({ total: 4, views: { all: 4, low: 1, out: 2 } })
        expect(all.data.branches.map((b: { name: string }) => b.name)).toEqual(["A", "B"])
        expect(all.data.source).toEqual({ synced: false, last_synced_at: null })
        expect(all.data.rows[0]).toEqual(
          expect.objectContaining({ id: items.plenty.item, stocked_total: 30, reserved_total: 0, available_total: 30 })
        )

        expect(titles(await list("?view=low"))).toEqual(["Cotton"])
        // Nothing left at a branch, or no stock record anywhere.
        expect(titles(await list("?view=out"))).toEqual(["Drops", "Elastic"])

        const search = await list(`?q=${encodeURIComponent(`cott`)}`)
        expect(titles(search)).toEqual(["Cotton"])
        expect(search.data.counts).toEqual({ total: 4, views: { all: 1, low: 1, out: 0 } })
        expect(titles(await list(`?q=drops-${run}`))).toEqual(["Drops"])
        expect(titles(await list("?q=%25"))).toEqual([])

        const page = await list("?limit=2&offset=2")
        expect(titles(page)).toEqual(["Drops", "Elastic"])
        expect(page.data.count).toBe(4)
        expect((await list("?limit=2&offset=10")).data).toEqual(expect.objectContaining({ rows: [], count: 4 }))
      })

      it("counts one branch when it is chosen", async () => {
        const atA = await list(`?location_id=${branchA}`)
        expect(titles(atA)).toEqual(["Bandage", "Cotton"])
        expect(atA.data.counts.views).toEqual({ all: 2, low: 1, out: 0 })
        expect(atA.data.rows[0]).toEqual(expect.objectContaining({ stocked_total: 10 }))
        expect(atA.data.branches).toHaveLength(2)
        expect((await list("?location_id=sloc_not_here")).status).toBe(404)
      })

      it("shows branch staff their branches only, and other stores nothing", async () => {
        const person = await createSellerUser(container, { email: `ios${run}@stock.test`, name: `Staff ${run}` })
        const { result } = await addSellerMemberWorkflow(container).run({
          input: { seller_id: sellerId, member_id: person.member.id, role_id: SellerRole.SELLER_ADMINISTRATION },
        })
        await call("post", `/vendor/sellers/${sellerId}/members/${(result as { id: string }).id}`, owner, {
          location_access: "selected",
          location_ids: [branchA],
        })
        const staff = { headers: { ...person.headers.headers, "x-seller-id": sellerId } }
        const mine = await list("", staff)
        expect(titles(mine)).toEqual(["Bandage", "Cotton"])
        expect(mine.data.rows[0].stocked_total).toBe(10)
        expect(mine.data.branches.map((b: { name: string }) => b.name)).toEqual(["A"])
        expect((await list(`?location_id=${branchB}`, staff)).status).toBe(404)
        const detail = await call("get", `/vendor/inventory-overview/${items.plenty.item}`, staff)
        expect(detail.data.item.branches.map((b: { name: string }) => b.name)).toEqual(["A"])
        expect(detail.data.item.stocked_total).toBe(10)

        // The person's own store has nothing, and can't open this store's item.
        expect((await list("", person.headers)).data.counts.total).toBe(0)
        expect((await call("get", `/vendor/inventory-overview/${items.plenty.item}`, person.headers)).status).toBe(404)
      })

      it("shows the switch per branch and the orders holding stock", async () => {
        const { item, product, variant } = items.plenty
        await call("post", `/vendor/products/${product}/availability`, owner, {
          is_available: false,
          variant_ids: [variant],
          location_ids: [branchA],
        })
        const order = await container.resolve<IOrderModuleService>(Modules.ORDER).createOrders({
          currency_code: "inr",
          items: [{ title: "Bandage", quantity: 3, unit_price: 90 }],
        })
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.ORDER]: { order_id: order.id },
          [MercurModules.SELLER]: { seller_id: sellerId },
        })
        const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)
        await inventory.createReservationItems([
          { inventory_item_id: item, location_id: branchB, quantity: 3, line_item_id: order.items![0].id },
        ])
        await inventory.createReservationItems([
          { inventory_item_id: item, location_id: branchA, quantity: 1, description: "Kept for the doctor" },
        ])

        const detail = (await call("get", `/vendor/inventory-overview/${item}`, owner)).data.item
        expect(detail).toEqual(
          expect.objectContaining({
            title: "Bandage",
            product: { id: product, title: "Bandage", is_live: true },
            variant_ids: [variant],
            is_available: true,
            stocked_total: 30,
            reserved_total: 4,
            available_total: 26,
          })
        )
        expect(detail.branches).toEqual([
          expect.objectContaining({ name: "A", stocked: 10, reserved: 1, available: 9, is_kept: true, is_synced: false, is_available: false }),
          expect.objectContaining({ name: "B", stocked: 20, reserved: 3, available: 17, is_kept: true, is_synced: false, is_available: true }),
        ])
        expect(detail.held_orders).toHaveLength(2)
        expect(detail.held_orders).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ order_id: order.id, display_id: order.display_id, location_id: branchB, quantity: 3 }),
            expect.objectContaining({ order_id: null, location_id: branchA, quantity: 1, description: "Kept for the doctor" }),
          ])
        )

        const empty = (await call("get", `/vendor/inventory-overview/${items.none.item}`, owner)).data.item
        expect(empty.branches.map((b: { is_kept: boolean }) => b.is_kept)).toEqual([false, false])
        expect((await call("get", "/vendor/inventory-overview/iitem_not_here", owner)).status).toBe(404)
      })

      it("marks counts a connected POS sets, and when it last did", async () => {
        const integration = container.resolve<Record<string, Create>>(MercurModules.INTEGRATION)
        const base = { seller_id: sellerId, provider_id: "test_pos" }
        const at = new Date("2026-12-20T10:00:00.000Z")
        await integration.createStoreIntegrations({ ...base, is_enabled: true })
        await integration.createIntegrationExternalItems({
          ...base, external_id: "1", name: "Bandage", raw_hash: "x", variant_id: items.plenty.variant, last_seen_at: at,
        })
        await integration.createIntegrationExternalItemLocations({
          ...base, item_external_id: "1", location_external_id: "9", synced_stock: 10, synced_stock_location_id: branchA,
        })
        const syncRun = { ...base, stream: "stock", trigger: "schedule", started_at: at }
        await integration.createIntegrationSyncRuns({ ...syncRun, status: "success", finished_at: at })
        await integration.createIntegrationSyncRuns({ ...syncRun, status: "failed", finished_at: new Date("2026-12-21T10:00:00.000Z") })

        expect((await list()).data.source).toEqual({ synced: true, last_synced_at: at.toISOString() })
        const detail = (await call("get", `/vendor/inventory-overview/${items.plenty.item}`, owner)).data.item
        expect(detail.branches.map((b: { is_synced: boolean }) => b.is_synced)).toEqual([true, false])
      })
    })
  },
})
