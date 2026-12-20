import { Children, ReactNode } from "react"

import { SingleColumnPage } from "@components/layout/pages"

import {
  TeamListTable,
  TeamListDataTable,
  TeamListHeader,
  TeamListActions,
  TeamListTitle,
} from "./_components"
import { UsersTabs } from "./_components/users-tabs"
import { TransferOwnership } from "./_components/transfer-ownership"
import { NoAccess } from "@components/common/no-access"
import { useVendorAccess } from "@hooks/api"

const Root = ({ children }: { children?: ReactNode }) => {
  const { access, can } = useVendorAccess()
  if (access && !can("seller_member:read")) {
    return (
      <SingleColumnPage hasOutlet={false}>
        <NoAccess />
      </SingleColumnPage>
    )
  }
  return (
    <SingleColumnPage hasOutlet>
      <UsersTabs />
      {Children.count(children) > 0 ? children : <TeamListTable />}
      <TransferOwnership />
    </SingleColumnPage>
  )
}

export const TeamListPage = Object.assign(Root, {
  Table: TeamListTable,
  Header: TeamListHeader,
  HeaderTitle: TeamListTitle,
  HeaderActions: TeamListActions,
  DataTable: TeamListDataTable,
})
