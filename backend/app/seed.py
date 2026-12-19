from sqlalchemy.orm import Session

from app.models import Board, Card, Column, User

DEFAULT_BOARD = [
    (
        "Backlog",
        [
            (
                "Competitor research",
                "Compare pricing and features across our top three competitors.",
            ),
            ("Blog post ideas", "Outline a series of articles for launch week."),
            (
                "Referral program",
                "Explore incentives for early adopters to invite friends.",
            ),
        ],
    ),
    (
        "To Do",
        [
            (
                "Landing page copy",
                "Write the headline, key benefits, and call to action.",
            ),
            ("Welcome email", "Draft a personal welcome for new signups."),
        ],
    ),
    (
        "In Progress",
        [
            (
                "Homepage design",
                "Refine the hero section and finalize the mobile layout.",
            ),
            ("Product demo", "Record a short walkthrough of the main features."),
            ("Analytics setup", "Track signups and first visits to the dashboard."),
        ],
    ),
    (
        "In Review",
        [
            ("Brand guidelines", "Check the updated color palette and typography."),
            (
                "Social media assets",
                "Review the launch graphics for LinkedIn and Instagram.",
            ),
        ],
    ),
    (
        "Done",
        [
            ("Project kickoff", "Align the team on milestones and launch goals."),
            ("User personas", "Define our core audience using customer interviews."),
        ],
    ),
]


def create_user_with_board(db: Session, username: str) -> User:
    user = User(
        username=username,
        board=Board(
            columns=[
                Column(
                    name=name,
                    position=position,
                    cards=[
                        Card(title=title, details=details, position=index)
                        for index, (title, details) in enumerate(cards)
                    ],
                )
                for position, (name, cards) in enumerate(DEFAULT_BOARD)
            ]
        ),
    )
    db.add(user)
    db.commit()
    return user


def seed(db: Session) -> None:
    if not db.query(User).filter_by(username="user").first():
        create_user_with_board(db, "user")
