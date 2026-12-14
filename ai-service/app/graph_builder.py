import networkx as nx

from app.schemas import AnalysisRequest


def build_workflow_graph(request: AnalysisRequest) -> nx.DiGraph:
    graph = nx.DiGraph()
    case_node = ("case", request.case.id)
    graph.add_node(case_node, kind="case", entity_id=request.case.id)

    for department_id in (
        request.case.originating_department_id,
        request.case.current_department_id,
    ):
        if department_id is not None:
            graph.add_edge(
                case_node,
                ("department", department_id),
                relation="case_department",
            )
    for department in request.departments:
        graph.add_node(
            ("department", department.id),
            kind="department",
            entity_id=department.id,
            name=department.name,
        )
    for task in request.tasks:
        task_node = ("task", task.id)
        graph.add_node(task_node, kind="task", entity_id=task.id)
        graph.add_edge(case_node, task_node, relation="has_task")
        if task.department_id is not None:
            graph.add_edge(
                task_node,
                ("department", task.department_id),
                relation="assigned_department",
            )
    for dependency in request.dependencies:
        graph.add_edge(
            ("task", dependency.depends_on_task_id),
            ("task", dependency.task_id),
            relation="prerequisite_for",
        )
    for referral in request.referrals:
        referral_node = ("referral", referral.id)
        sending_node = ("department", referral.sending_department_id)
        receiving_node = ("department", referral.receiving_department_id)
        graph.add_node(referral_node, kind="referral", entity_id=referral.id)
        graph.add_edge(case_node, referral_node, relation="has_referral")
        graph.add_edge(sending_node, referral_node, relation="sent_referral")
        graph.add_edge(referral_node, receiving_node, relation="received_referral")
    for activity in request.activities:
        activity_node = ("activity", activity.id)
        graph.add_node(activity_node, kind="activity", entity_id=activity.id)
        graph.add_edge(case_node, activity_node, relation="has_activity")

    return graph
